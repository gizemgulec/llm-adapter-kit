// The only place that knows which implementation stands behind each port. Shared by the server and the
// eval set, so the evals measure exactly what users get.
import { InsuranceAssistant } from "../src/domain/llm/insuranceAssistant.js";
import { PolicyAgent } from "../src/domain/llm/policyAgent.js";
import { RagPipeline } from "../src/domain/llm/ragPipeline.js";
import { Retriever } from "../src/domain/llm/retriever.js";
import { GeminiAdapter } from "../src/domain/llm/adapters/geminiAdapter.js";
import { GeminiEmbeddingAdapter } from "../src/domain/llm/adapters/geminiEmbeddingAdapter.js";
import { JsonPolicyStore } from "../src/domain/llm/adapters/jsonPolicyStore.js";
import { loadKnowledge } from "../src/domain/llm/knowledgeBase.js";
import { FallbackProvider } from "../src/domain/llm/fallbackProvider.js";
import { ResilientEmbeddingProvider } from "../src/domain/llm/resilientEmbeddingProvider.js";
import { TaskRouter } from "../src/domain/llm/taskRouter.js";

export function createServices(apiKey: string) {
  // Simple questions go to the fast, cheap model and difficult ones to the more capable model (see taskFor).
  // Each is the other's fallback. A second real provider goes in these lists.
  const cheap = new GeminiAdapter(apiKey, "gemini-3.5-flash-lite");
  const reasoning = new GeminiAdapter(apiKey, "gemini-3.6-flash");
  const llm = new TaskRouter({
    cheap: new FallbackProvider([cheap, reasoning]),
    reasoning: new FallbackProvider([reasoning, cheap]),
  });

  const embedder = new ResilientEmbeddingProvider(new GeminiEmbeddingAdapter(apiKey));
  const retriever = new Retriever(embedder, loadKnowledge(embedder.name));

  return {
    assistant: new InsuranceAssistant(new RagPipeline(llm, retriever), new PolicyAgent(llm, retriever)),
    policies: new JsonPolicyStore(),
  };
}
