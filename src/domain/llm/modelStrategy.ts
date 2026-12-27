// src/domain/llm/modelStrategy.ts
import type { LLMProvider, TaskType } from "./llmProvider.js";
import { GeminiAdapter } from "./adapters/geminiAdapter.js";

// The strategy selects which model to use based on the task type.
// The rule "simple task -> cheaper model, difficult task -> more capable model" lives here.
// RagPipeline's taskFor() decides which questions count as difficult.
export class ModelStrategy {
  constructor(private apiKey: string) {}

  select(task: TaskType): LLMProvider {
    switch (task) {
      case "cheap":
        // Simple tasks: fast and inexpensive model
        return new GeminiAdapter(this.apiKey, "gemini-3.5-flash-lite");
      case "reasoning":
        // Difficult tasks: more capable model
        return new GeminiAdapter(this.apiKey, "gemini-3.6-flash");
      default:
        throw new Error(`Bilinmeyen task tipi: ${task}`);
    }
  }
}
