// src/domain/llm/RagPipeline.ts
import type { ChatTurn, CompletionInput, LLMProvider, TaskType } from "./types.js";
import type { Retriever, RetrievedDocument } from "./Retriever.js";

// Shown when the documents don't answer the question.
export const DONT_KNOW_ANSWER = "Bu konuda bilgim yok.";

// How many earlier questions a follow-up is searched together with (see findDocuments).
const MAX_CONTEXT_QUESTIONS = 3;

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
  for await (const text of answer) {
    if (grounded) {
      yield text;
      continue;
    }
    held += text;
    // Only up to the last "]": a chunk can end inside an id, and "kasko-a-1" is also the start of "kasko-a-1-2".
    if (citedSources(held.slice(0, held.lastIndexOf("]") + 1), sources).length > 0) {
      grounded = true;
      yield held;
    }
  }
  if (!grounded) {
    console.log("[Kaynaksız cevap gösterilmedi]:", held.trim());
    yield DONT_KNOW_ANSWER;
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
    return { answer: onlyGrounded(this.provider.stream(input), sources), sources };
  }

  // Follow-up questions like "Nereden yapabilirim?" don't name their topic, so on their own they
  // find no document. In that case, search again with an earlier question for context: the most
  // recent one that finds documents, among the last MAX_CONTEXT_QUESTIONS. Not just the last one:
  // after "Kasko cam?" → "Evcil hayvan?" (no documents), "Muafiyet var mı?" is about the cam
  // question, two turns back.
  // This runs only when the question alone finds nothing: always adding the previous question
  // pulled the previous topic's document into unrelated questions. A document pulled in by
  // mistake isn't shown, because only cited sources are (see citedSources). Rewriting the
  // question with an LLM call was more accurate, but added ~13s per follow-up in testing.
  private async findDocuments(question: string, history: ChatTurn[]): Promise<RetrievedDocument[]> {
    const docs = await this.retriever.retrieve(question);
    if (docs.length > 0) return docs;

    const earlierQuestions = history
      .filter((turn) => turn.role === "user")
      .map((turn) => turn.content)
      .slice(-MAX_CONTEXT_QUESTIONS)
      .reverse(); // newest first
    if (earlierQuestions.length === 0) return [];

    console.log("[Takip sorusu]: önceki sorularla birlikte aranıyor");
    // Searched in parallel; the newest question that finds documents wins.
    const results = await Promise.all(
      earlierQuestions.map((earlier) => this.retriever.retrieve(`${earlier}\n${question}`))
    );
    return results.find((found) => found.length > 0) ?? [];
  }

  private async prepare(
    question: string,
    history: ChatTurn[]
  ): Promise<{ input: CompletionInput; sources: RetrievedDocument[] }> {
    // --- 1. RETRIEVAL: Find the most relevant documents (now multiple) ---
    const docs = await this.findDocuments(question, history);
    console.log(`[Bulunan belge sayısı]: ${docs.length}`);
    docs.forEach((doc) => console.log(`  Kaynak: ${doc.id}`));

    // --- 2. AUGMENTED: Send the documents to the AI along with the question ---
    // Number multiple documents and combine them into a single text
    const context = docs.map((doc) => `[Kaynak: ${doc.id}] ${doc.title}\n${doc.content}`).join("\n\n");
    const prompt =
      `Aşağıdaki bilgilere dayanarak soruyu yanıtla. ` +
      // A real id as the example: with a placeholder like [kaynak-id], the model copied its wording.
      `Her iddianın sonunda, dayandığı kaynağın kimliğini köşeli parantez içinde aynen yaz, ` +
      `örneğin [${docs[0]?.id}]. Paranteze madde veya bent numarası ekleme. ` +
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
          "Önce soruya doğrudan cevap ver, sonra kısaca açıkla. Kısa ve sade yaz.",
        // Earlier turns let the model understand the follow-up. Only the current question carries
        // documents; earlier answers already contain what was taken from theirs.
        messages: [...history, { role: "user", content: prompt }],
        task: taskFor(question),
      },
      sources: docs,
    };
  }
}
