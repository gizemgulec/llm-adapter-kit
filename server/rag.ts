// server/rag.ts
// Wires the real providers into the RAG pipeline and the policy agent. Shared by the server and the eval set,
// so the evals measure exactly what users get.
import { RagPipeline } from "../src/domain/llm/ragPipeline.js";
import { FallbackProvider } from "../src/domain/llm/fallbackProvider.js";
import { Retriever } from "../src/domain/llm/retriever.js";
import { loadKnowledge } from "../src/domain/llm/knowledgeBase.js";
import { ModelStrategy } from "../src/domain/llm/modelStrategy.js";
import { TaskRouter } from "../src/domain/llm/taskRouter.js";
import { PolicyAgent } from "../src/domain/llm/policyAgent.js";
import { JsonPolicyStore } from "../src/domain/llm/adapters/jsonPolicyStore.js";
import { GeminiEmbeddingAdapter } from "../src/domain/llm/adapters/geminiEmbeddingAdapter.js";

export function createServices(apiKey: string) {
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
  const retriever = new Retriever(embedder, loadKnowledge(embedder.name));
  return {
    rag: new RagPipeline(provider, retriever),
    policyAgent: new PolicyAgent(provider, retriever),
    policies: new JsonPolicyStore(),
  };
}
