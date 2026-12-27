// What a text is embedded for. Questions and the documents that answer them are worded differently,
// and embedding models can take that into account.
export type EmbeddingPurpose = "question" | "document";

// Turns text into a vector that represents its meaning (an embedding).
// Vectors from different models aren't comparable, so the same provider must embed
// both the documents and the questions searched against them.
export interface EmbeddingProvider {
  readonly name: string;
  embed(text: string, purpose: EmbeddingPurpose, signal?: AbortSignal): Promise<number[]>;
}
