import { cosineSimilarity } from "../domain/cosineSimilarity.js";
import type { EmbeddedChunk, RetrievedDocument } from "../domain/documents.js";
import type { EmbeddingProvider } from "./ports/embeddingProvider.js";

// Only filters out clearly unrelated questions; the model decides whether the documents really
// answer the question. No threshold separates the two: measured with gemini-embedding-001 on 38
// questions, the right document scored 0.675–0.79 (one outlier at 0.638), while questions the texts
// don't answer reached 0.705. Re-measure when the documents or the embedding model change.
export const MIN_RELEVANCE_SCORE = 0.67;
// In the same measurement the right document was among the first 2 for 25 of 27 questions, but some
// everyday questions are far from the legal wording: for "Trafik sigortası kendi aracımın hasarını
// öder mi?" the article that answers it ranks 7th.
export const MAX_DOCUMENTS = 8;

export interface RetrieveOptions {
  topN?: number;
  minScore?: number;
  // Searches only the documents whose id starts with this, e.g. "trafik-".
  idPrefix?: string;
}

// Semantic search: embeds the question and returns the documents closest to it in meaning.
export class Retriever {
  constructor(
    private readonly embedder: EmbeddingProvider,
    private readonly documents: EmbeddedChunk[]
  ) {}

  async retrieve(
    question: string,
    { topN = MAX_DOCUMENTS, minScore = MIN_RELEVANCE_SCORE, idPrefix = "" }: RetrieveOptions = {}
  ): Promise<RetrievedDocument[]> {
    const questionVector = await this.embedder.embed(question, "question");
    return this.documents
      .filter((doc) => doc.id.startsWith(idPrefix))
      .map(({ vector, ...doc }) => ({ ...doc, score: cosineSimilarity(questionVector, vector) }))
      .filter((doc) => doc.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, topN);
  }
}
