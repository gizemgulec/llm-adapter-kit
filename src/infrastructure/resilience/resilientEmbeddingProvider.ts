import type { EmbeddingProvider, EmbeddingPurpose } from "../../application/ports/embeddingProvider.js";
import { ProviderUnavailableError, describeError } from "../../application/errors.js";
import { withRetry } from "./retry.js";
import { withTimeout } from "./timeout.js";

// Time limit for one embedding call. Embeddings are much faster than generating an answer.
export const EMBEDDING_TIMEOUT_MS = 10_000;

// Retries transient errors, but never falls back to another embedding model:
// its vectors wouldn't be comparable with the stored document vectors.
export class ResilientEmbeddingProvider implements EmbeddingProvider {
  readonly name: string;
  private readonly timeoutMs: number;

  constructor(
    private readonly inner: EmbeddingProvider,
    options: { timeoutMs?: number } = {}
  ) {
    this.name = inner.name;
    this.timeoutMs = options.timeoutMs ?? EMBEDDING_TIMEOUT_MS;
  }

  async embed(text: string, purpose: EmbeddingPurpose): Promise<number[]> {
    try {
      return await withRetry(() =>
        withTimeout(this.timeoutMs, (signal) => this.inner.embed(text, purpose, signal))
      );
    } catch (err) {
      throw new ProviderUnavailableError(`Embedding servisi (${this.name}) başarısız oldu: ${describeError(err)}`, err);
    }
  }
}
