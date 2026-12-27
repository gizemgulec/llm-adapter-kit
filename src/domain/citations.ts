import type { RetrievedDocument } from "./documents.js";

// Shown when the documents don't answer the question.
export const DONT_KNOW_ANSWER = "Bu konuda bilgim yok.";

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
