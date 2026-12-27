// src/domain/llm/ragPipeline.ts
import type { ChatTurn, CompletionInput, LLMProvider, TaskType } from "./types.js";
import type { Retriever, RetrievedDocument } from "./retriever.js";
import { answerFormatFor, keepFirstLabel } from "./answerFormat.js";
import { mergeParts } from "./articleParts.js";
import { insuranceOfFollowUp } from "./conversationTopic.js";
import { ProviderUnavailableError, describeError } from "./errors.js";
import { isRetryable } from "./retry.js";

// Shown when the documents don't answer the question.
export const DONT_KNOW_ANSWER = "Bu konuda bilgim yok.";

// How far back to look for the topic of a follow-up that finds nothing on its own (see findDocuments).
const MAX_CONTEXT_QUESTIONS = 3;
// A follow-up that does find documents is also searched together with this many earlier questions. Two,
// not one: after "Alkollü kaza?" → "Peki trafik sigortası?", "Parayı benden geri ister mi?" needs both.
const JOINED_QUESTIONS = 2;
// How many documents of that second search are added. In testing, the right one was among the first 2.
const CONTEXT_DOCUMENTS = 3;

// The documents the answer actually cites. The prompt asks the model to cite each claim as
// [id]. Retrieval can return a document that turns out to be irrelevant (e.g. the previous
// topic's document for an unrelated follow-up); the model doesn't cite it, so it isn't shown.
// An answer that cites nothing (e.g. "Bu konuda bilgim yok") shows no sources: showing none
// is better than showing a wrong one.
export function citedSources(answer: string, sources: RetrievedDocument[]): RetrievedDocument[] {
  return sources.filter((doc) => {
    const id = doc.id.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    // The id as a whole token, so "kasko-cam" doesn't match inside "kasko-cam-2"
    return new RegExp(String.raw`(?<![\w-])${id}(?![\w-])`).test(answer);
  });
}

// The documents as the model sees them, each with the id it should cite.
export function formatDocuments(docs: RetrievedDocument[]): string {
  return docs.map((doc) => `[Kaynak: ${doc.id}] ${doc.title}\n${doc.content}`).join("\n\n");
}

// Passes the answer on only once it has cited a retrieved document, and replaces it with
// DONT_KNOW_ANSWER if it never does. An uncited answer isn't based on the documents: asked about the
// no-claims discount, the model invented a rule and attributed it to the general terms, every time.
// The prompt forbids this, but only a check can guarantee it. It doesn't catch an invented sentence
// in an answer that also cites a document.
export async function* onlyGrounded(
  answer: AsyncIterable<string>,
  sources: RetrievedDocument[]
): AsyncIterable<string> {
  let held = "";
  let grounded = false;
  let labelled = false;
  const oneLabel = (piece: string) => {
    const result = keepFirstLabel(piece, labelled);
    labelled = result.labelled;
    return result.text;
  };
  for await (const text of answer) {
    held += text;
    // Only up to the last "]": a chunk can end inside an id, and "kasko-a-1" is also the start of "kasko-a-1-2".
    grounded ||= citedSources(held.slice(0, held.lastIndexOf("]") + 1), sources).length > 0;
    if (!grounded) continue;
    // The headline is the last line. Later lines are held back until complete, so its label can be corrected
    // or, if it is a second one, removed.
    const lineStart = held.lastIndexOf("\n");
    const ready = lineStart === -1 ? held : held.slice(0, lineStart);
    held = held.slice(ready.length);
    const lines = oneLabel(ready);
    if (lines) yield lines;
  }
  if (grounded) {
    const rest = oneLabel(held);
    if (rest) yield rest;
  } else {
    console.log("[Kaynaksız cevap gösterilmedi]:", held.trim());
    yield DONT_KNOW_ANSWER;
  }
}

// Starts the answer over, once, if it is cut off before any of it was passed on. Gemini sometimes ends a stream
// in the middle ("Incomplete JSON segment at the end"). FallbackProvider can't retry after the first chunk, but
// onlyGrounded holds the text back until the first citation, so here it is known whether the user saw any.
// Once something was passed on, the error goes to the caller: a second answer would repeat the text.
export async function* restartIfCutOff(start: () => AsyncIterable<string>): AsyncIterable<string> {
  let shown = false;
  try {
    for await (const text of start()) {
      shown = true;
      yield text;
    }
  } catch (err) {
    // ProviderUnavailableError: every provider was already tried, or the stream hung for the full time limit.
    if (shown || err instanceof ProviderUnavailableError || !isRetryable(err)) throw err;
    console.log(`[Cevap yarıda kesildi, baştan deneniyor]: ${describeError(err)}`);
    yield* start();
  }
}

async function* once(text: string): AsyncIterable<string> {
  yield text;
}

// Chooses the model by the question itself, so it costs no extra LLM call. Comparisons, several
// questions at once and long descriptions of a situation go to the more capable model.
// The number of documents found says nothing here: most questions find several related articles.
export function taskFor(question: string): TaskType {
  const compares = /\b(fark|karşılaştır|karsilastir|hangisi|aynı mı|ayni mi)/i.test(question);
  const severalQuestions = (question.match(/\?/g)?.length ?? 0) > 1;
  return compares || severalQuestions || question.length > 120 ? "reasoning" : "cheap";
}

// `history` holds the earlier turns of the conversation, oldest first, without the current question.
// The pipeline is stateless: the caller (the mobile app) keeps the conversation and sends it each time.
export class RagPipeline {
  constructor(
    private readonly provider: LLMProvider,
    private readonly retriever: Retriever
  ) {}

  async ask(
    question: string,
    history: ChatTurn[] = []
  ): Promise<{ answer: string; sources: RetrievedDocument[] }> {
    const { input, sources } = await this.prepare(question, history);
    if (sources.length === 0) return { answer: DONT_KNOW_ANSWER, sources: [] };

    // --- 3. GENERATION: Have the AI generate an answer based on the documents ---
    const result = await this.provider.complete(input);
    let answer = "";
    for await (const text of onlyGrounded(once(result.text.trim()), sources)) answer += text;
    return { answer, sources: citedSources(answer, sources) };
  }

  // Same flow as ask(), but the answer is streamed chunk by chunk.
  // `sources` are all the retrieved documents. The caller should show only the ones the
  // answer cites: pass them through citedSources() once the answer is complete.
  async askStream(
    question: string,
    history: ChatTurn[] = []
  ): Promise<{ answer: AsyncIterable<string>; sources: RetrievedDocument[] }> {
    const { input, sources } = await this.prepare(question, history);
    if (sources.length === 0) return { answer: once(DONT_KNOW_ANSWER), sources };
    const start = () => onlyGrounded(this.provider.stream(input), sources);
    return { answer: restartIfCutOff(start), sources };
  }

  // Follow-up questions often leave out their topic, so they are searched twice: alone, and together
  // with the last questions. After "Alkollü kaza yaparsam kasko öder mi?", "Peki trafik sigortası?"
  // finds 8 general articles on its own; the one about alcohol ranks 30th alone and 2nd with context.
  // The second search only adds documents and never replaces the question's own: with context alone,
  // the previous topic's documents pushed out those of a question about something new. An unrelated
  // document isn't shown, because only cited sources are (see citedSources). Rewriting the question
  // with an LLM call was more accurate, but added ~13s per follow-up in testing.
  // A follow-up that doesn't name an insurance is searched only in the one the conversation is about.
  private async findDocuments(question: string, history: ChatTurn[]): Promise<RetrievedDocument[]> {
    const earlierQuestions = history
      .filter((turn) => turn.role === "user")
      .map((turn) => turn.content)
      .slice(-MAX_CONTEXT_QUESTIONS);
    if (earlierQuestions.length === 0) return this.retriever.retrieve(question);

    const insurance = insuranceOfFollowUp(question, history);
    if (insurance) console.log(`[Takip sorusu]: yalnızca ${insurance} maddelerinde aranıyor`);
    const search = (text: string) =>
      this.retriever.retrieve(text, insurance ? { idPrefix: `${insurance}-` } : {});

    const [own, withContext] = await Promise.all([
      search(question),
      search([...earlierQuestions.slice(-JOINED_QUESTIONS), question].join("\n")),
    ]);
    if (own.length > 0) {
      const ownIds = new Set(own.map((doc) => doc.id));
      const added = withContext.slice(0, CONTEXT_DOCUMENTS).filter((doc) => !ownIds.has(doc.id));
      if (added.length > 0) console.log(`[Takip sorusu]: konuşmadan ${added.length} belge eklendi`);
      return [...own, ...added];
    }

    // The question alone finds nothing (e.g. "Nereden yapabilirim?"): use the most recent earlier
    // question that finds documents. Not just the last one: after "Kasko cam?" → "Evcil hayvan?"
    // (no documents), "Muafiyet var mı?" is about the cam question, two turns back.
    console.log("[Takip sorusu]: önceki sorularla birlikte aranıyor");
    if (earlierQuestions.length === 1) return withContext; // the same search
    const results = await Promise.all(
      earlierQuestions.reverse().map((earlier) => search(`${earlier}\n${question}`))
    );
    return results.find((found) => found.length > 0) ?? [];
  }

  private async prepare(
    question: string,
    history: ChatTurn[]
  ): Promise<{ input: CompletionInput; sources: RetrievedDocument[] }> {
    // --- 1. RETRIEVAL: Find the most relevant documents (now multiple) ---
    const docs = mergeParts(await this.findDocuments(question, history));
    console.log(`[Bulunan belge sayısı]: ${docs.length}`);
    docs.forEach((doc) => console.log(`  Kaynak: ${doc.id}`));

    // --- 2. AUGMENTED: Send the documents to the AI along with the question ---
    const context = formatDocuments(docs);
    const prompt =
      `Aşağıdaki bilgilere dayanarak soruyu yanıtla. ` +
      // A real id as the example: with a placeholder like [kaynak-id], the model copied its wording.
      `Her iddianın sonunda, dayandığı kaynağın kimliğini köşeli parantez içinde aynen yaz, ` +
      `örneğin [${docs[0]?.id}]. Paranteze madde veya bent numarası ekleme. ` +
      // Without the list, the model turned item "4.5" of kasko-a-4-1 into [kasko-a-4-5], which is no document.
      `Yalnızca şu kimlikleri kullanabilirsin: ${docs.map((doc) => doc.id).join(", ")}. ` +
      `Eğer bilgiler soruyu yanıtlamaya yetmiyorsa, kaynak yazmadan sadece "Bu konuda bilgim yok." de.\n\n` +
      `BİLGİLER:\n${context}\n\n` +
      `SORU: ${question}`;

    return {
      input: {
        system:
          "Sen bir Sigorta destek asistanısın. Sadece verilen bilgilere dayan; onlarda yazmayan bir " +
          "kuralı genel bilginden ekleme. " +
          "Bilgiler sigorta genel şartlarından alınmıştır. Kasko ile trafik sigortasının kuralları " +
          "farklıdır: birinin kuralını diğeri için kullanma. Yalnızca sorulan sigortayı anlat; soru " +
          "hangisi olduğunu söylemiyorsa konuşmada geçeni esas al. " +
          "Soru önceki konuşmanın devamıysa, orada konuşulan duruma göre cevap ver. " +
          answerFormatFor(question, history),
        // Earlier turns let the model understand the follow-up. Only the current question carries
        // documents; earlier answers already contain what was taken from theirs.
        messages: [...history, { role: "user", content: prompt }],
        task: taskFor(question),
      },
      sources: docs,
    };
  }
}
