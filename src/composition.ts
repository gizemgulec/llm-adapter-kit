// The only place that knows which implementation stands behind each port. Shared by the server and the
// eval set, so the evals measure exactly what users get.
import { InsuranceAssistant } from "./application/insuranceAssistant.js";
import { PolicyAgent } from "./application/policyAgent.js";
import { RagPipeline } from "./application/ragPipeline.js";
import { Retriever } from "./application/retriever.js";
import { GeminiEmbeddingAdapter } from "./infrastructure/gemini/geminiEmbeddingAdapter.js";
import { JsonPolicyStore } from "./infrastructure/jsonPolicyStore.js";
import { loadKnowledge } from "./infrastructure/knowledgeBase.js";
import { ProviderFactory } from "./infrastructure/providerFactory.js";
import { FallbackProvider } from "./infrastructure/resilience/fallbackProvider.js";
import { ResilientEmbeddingProvider } from "./infrastructure/resilience/resilientEmbeddingProvider.js";
import { TaskRouter } from "./infrastructure/taskRouter.js";

// Also used by the examples.
export const CHEAP_MODEL = { provider: "gemini", model: "gemini-3.5-flash-lite" } as const;

export function createServices(apiKey: string) {
  // Simple questions go to the fast, cheap model and difficult ones to the more capable model (see taskFor).
  // Each is the other's fallback. A second real provider goes in these lists.
  const providers = new ProviderFactory({ gemini: apiKey });
  const cheap = providers.create(CHEAP_MODEL);
  const reasoning = providers.create({ provider: "gemini", model: "gemini-3.6-flash" });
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
