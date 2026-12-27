// src/domain/llm/adapters/geminiEmbeddingAdapter.ts
import { GoogleGenAI } from "@google/genai";
import type { EmbeddingProvider, EmbeddingPurpose } from "../embeddingProvider.js";

const TASK_TYPES: Record<EmbeddingPurpose, string> = {
  question: "RETRIEVAL_QUERY",
  document: "RETRIEVAL_DOCUMENT",
};

// An adapter that maps Gemini embeddings to our common EmbeddingProvider interface.
export class GeminiEmbeddingAdapter implements EmbeddingProvider {
  readonly name: string;
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model = "gemini-embedding-001"
  ) {
    this.name = model; // identifies the vectors: they aren't comparable between models
    this.client = new GoogleGenAI({ apiKey });
  }

  async embed(text: string, purpose: EmbeddingPurpose, signal?: AbortSignal): Promise<number[]> {
    const result = await this.client.models.embedContent({
      model: this.model,
      contents: text,
      config: { taskType: TASK_TYPES[purpose], ...(signal ? { abortSignal: signal } : {}) },
    });

    // An empty vector would silently score 0 against every document ("no documents found"),
    // so treat it as an error instead.
    const values = result.embeddings?.[0]?.values;
    if (!values?.length) {
      throw new Error(`${this.model} boş embedding döndürdü.`);
    }
    return values;
  }
}
