// src/domain/llm/retriever.ts
import type { EmbeddingProvider } from "./types.js";
import type { EmbeddedChunk } from "./knowledgeBase.js";
import { cosineSimilarity } from "./embeddings.js";
import { ProviderUnavailableError, describeError } from "./errors.js";
import { withRetry } from "./retry.js";
import { withTimeout } from "./timeout.js";

// Time limit for one embedding call. Embeddings are much faster than generating an answer.
export const EMBEDDING_TIMEOUT_MS = 10_000;

export interface RetrievedDocument {
  id: string;
  title: string;
  content: string;
  score: number;
  articleId?: string; // set on search results: the article this is (a part of)
  parts?: string[]; // set by mergeParts: the ids of the parts this document was joined from
}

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
  private readonly timeoutMs: number;

  constructor(
    private readonly embedder: EmbeddingProvider,
    private readonly documents: EmbeddedChunk[],
    options: { timeoutMs?: number } = {}
  ) {
    this.timeoutMs = options.timeoutMs ?? EMBEDDING_TIMEOUT_MS;
  }

  async retrieve(
    question: string,
    { topN = MAX_DOCUMENTS, minScore = MIN_RELEVANCE_SCORE, idPrefix = "" }: RetrieveOptions = {}
  ): Promise<RetrievedDocument[]> {
    const questionVector = await this.embed(question);
    return this.documents
      .filter((doc) => doc.id.startsWith(idPrefix))
      .map(({ vector, ...doc }) => ({ ...doc, score: cosineSimilarity(questionVector, vector) }))
      .filter((doc) => doc.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, topN);
  }

  // Retries transient errors, but never falls back to another embedding model:
  // its vectors wouldn't be comparable with the stored document vectors.
  private async embed(text: string): Promise<number[]> {
    try {
      return await withRetry(() =>
        withTimeout(this.timeoutMs, (signal) => this.embedder.embed(text, "question", signal))
      );
    } catch (err) {
      throw new ProviderUnavailableError(
        `Embedding servisi (${this.embedder.name}) başarısız oldu: ${describeError(err)}`,
        err
      );
    }
  }
}
