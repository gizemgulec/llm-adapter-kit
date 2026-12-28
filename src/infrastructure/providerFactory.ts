import type { LLMProvider } from "../application/ports/llmProvider.js";
import { GeminiAdapter, type GeminiThinking } from "./gemini/geminiAdapter.js";
import { MockAdapter } from "./mockAdapter.js";

export type ProviderConfig = { provider: "gemini"; model: string; thinking?: GeminiThinking } | { provider: "mock" };

// Creates a model provider from its configuration. Whoever needs one says what it wants, not which class
// that is or how it gets its key. A new provider is an adapter and a case here.
export class ProviderFactory {
  constructor(private readonly keys: { gemini: string }) {}

  create(config: ProviderConfig): LLMProvider {
    switch (config.provider) {
      case "gemini":
        return new GeminiAdapter(this.keys.gemini, config.model, config.thinking);
      case "mock":
        return new MockAdapter();
    }
  }
}
