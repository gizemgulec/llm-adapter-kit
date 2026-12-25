// server/rag.ts
// Wires the real providers into the RAG pipeline. Shared by the server and the eval set,
// so the evals measure exactly what users get.
import { RagPipeline } from "../src/domain/llm/RagPipeline.js";
import { FallbackProvider } from "../src/domain/llm/FallbackProvider.js";
import { Retriever } from "../src/domain/llm/Retriever.js";
import { loadKnowledge } from "../src/domain/llm/knowledgeBase.js";
import { ModelStrategy } from "../src/domain/llm/ModelStrategy.js";
import { TaskRouter } from "../src/domain/llm/TaskRouter.js";
import { GeminiEmbeddingAdapter } from "../src/domain/llm/adapters/GeminiEmbeddingAdapter.js";

export function createRag(apiKey: string): RagPipeline {
  // Each task type has its own model, and the other model is its fallback.
  // Only real providers here. MockAdapter is for tests: as a fallback it would send its
  // placeholder text to users as if it were a real answer. Add a second real provider to these lists.
  const strategy = new ModelStrategy(apiKey);
  const cheap = strategy.select("cheap");
  const reasoning = strategy.select("reasoning");
  const provider = new TaskRouter({
    cheap: new FallbackProvider([cheap, reasoning]),
    reasoning: new FallbackProvider([reasoning, cheap]),
  });
  const embedder = new GeminiEmbeddingAdapter(apiKey);
  return new RagPipeline(provider, new Retriever(embedder, loadKnowledge(embedder.name)));
}
