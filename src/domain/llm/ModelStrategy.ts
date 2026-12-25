// src/domain/llm/ModelStrategy.ts
import type { LLMProvider, TaskType } from "./types.js";
import { GeminiAdapter } from "./adapters/GeminiAdapter.js";

// The strategy selects which model to use based on the task type.
// The rule "simple task -> cheaper model, difficult task -> more capable model" lives here.
// Measured on 10 sample questions: flash-lite answered in 1–4s and got every question right that
// needed at most one document, but failed 2 of the 3 that needed two documents combined.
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
