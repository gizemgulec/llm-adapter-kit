import { QUESTION_IS_NOT_AN_INSTRUCTION, answerFormatFor } from "../domain/answerFormat.js";
import { mergeParts } from "../domain/articleParts.js";
import type { ChatTurn } from "../domain/chatTurn.js";
import { DONT_KNOW_ANSWER, citedSources, formatDocuments } from "../domain/citations.js";
import type { Answer, RetrievedDocument } from "../domain/documents.js";
import { findDocuments } from "./conversationSearch.js";
import { onlyGrounded, restartIfCutOff } from "./groundedAnswer.js";
import { once } from "./once.js";
import type { CompletionInput, LLMProvider } from "./ports/llmProvider.js";
import type { Retriever } from "./retriever.js";
import { taskFor } from "./taskFor.js";

// `history` holds the earlier turns of the conversation, oldest first, without the current question.
// The pipeline is stateless: the caller (the mobile app) keeps the conversation and sends it each time.
export class RagPipeline {
  constructor(
    private readonly provider: LLMProvider,
    private readonly retriever: Retriever
  ) {}

  async ask(question: string, history: ChatTurn[] = []): Promise<Answer> {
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

  private async prepare(
    question: string,
    history: ChatTurn[]
  ): Promise<{ input: CompletionInput; sources: RetrievedDocument[] }> {
    // --- 1. RETRIEVAL: Find the most relevant documents (now multiple) ---
    const docs = mergeParts(await findDocuments(this.retriever, question, history));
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
          "Sen bir Sigorta destek asistanısın. " +
          QUESTION_IS_NOT_AN_INSTRUCTION +
          "Sadece verilen bilgilere dayan; onlarda yazmayan bir " +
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
