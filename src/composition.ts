// The only place that knows which implementation stands behind each port. Shared by the server and the
// eval set, so the evals measure exactly what users get.
import { InsuranceAssistant } from "./application/insuranceAssistant.js";
import { PolicyAgent } from "./application/policyAgent.js";
import type { TaskType } from "./application/ports/llmProvider.js";
import { RagPipeline } from "./application/ragPipeline.js";
import { Retriever } from "./application/retriever.js";
import { GeminiEmbeddingAdapter } from "./infrastructure/gemini/geminiEmbeddingAdapter.js";
import { JsonPolicyStore } from "./infrastructure/jsonPolicyStore.js";
import { loadKnowledge } from "./infrastructure/knowledgeBase.js";
import { MeasuredProvider, logModelCall, type ModelCall } from "./infrastructure/measuredProvider.js";
import { ProviderFactory, type ProviderConfig } from "./infrastructure/providerFactory.js";
import { FallbackProvider } from "./infrastructure/resilience/fallbackProvider.js";
import { ResilientEmbeddingProvider } from "./infrastructure/resilience/resilientEmbeddingProvider.js";
import { TaskRouter } from "./infrastructure/taskRouter.js";

// Also used by the examples.
export const CHEAP_MODEL = { provider: "gemini", model: "gemini-3.5-flash-lite" } as const;

export interface ServiceOptions {
  // Receives the time and tokens of every request to a model. The evals collect them; the server logs them.
  onModelCall?: (call: ModelCall) => void;
  // Every question goes to the model of this task type, without a fallback. Only for comparisons in the evals.
  onlyModel?: TaskType;
}

export function createServices(apiKey: string, { onModelCall = logModelCall, onlyModel }: ServiceOptions = {}) {
  // The same fast model answers every question, but thinks longer about the difficult ones (see taskFor).
  // gemini-3.6-flash is only the last resort: it took about 20s per answer at every thinking level, and often
  // timed out. It has its own daily quota, so it can still answer when the other one is used up.
  const providers = new ProviderFactory({ gemini: apiKey });
  const create = (config: ProviderConfig) => new MeasuredProvider(providers.create(config), onModelCall);
  const cheap = create(CHEAP_MODEL);
  const reasoning = create({ ...CHEAP_MODEL, thinking: "medium" });
  const lastResort = create({ provider: "gemini", model: "gemini-3.6-flash" });
  // The cheap model is listed twice: when a request hangs, asking it again is faster than the last resort.
  // A second real provider goes in these lists.
  const llm = onlyModel
    ? new FallbackProvider([{ cheap, reasoning }[onlyModel]])
    : new TaskRouter({
        cheap: new FallbackProvider([cheap, cheap, lastResort]),
        reasoning: new FallbackProvider([reasoning, cheap, lastResort]),
      });

  const embedder = new ResilientEmbeddingProvider(new GeminiEmbeddingAdapter(apiKey));
  const retriever = new Retriever(embedder, loadKnowledge(embedder.name));

  return {
    assistant: new InsuranceAssistant(new RagPipeline(llm, retriever), new PolicyAgent(llm, retriever)),
    policies: new JsonPolicyStore(),
  };
}
