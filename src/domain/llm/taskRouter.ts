// src/domain/llm/taskRouter.ts
import type { CompletionInput, CompletionResult, LLMProvider, TaskType } from "./llmProvider.js";

// Sends each request to the provider for its task type (CompletionInput.task).
// It is itself an LLMProvider, so the layers above don't know that several models are in use.
export class TaskRouter implements LLMProvider {
  readonly name = "task-router";

  constructor(private readonly providers: Record<TaskType, LLMProvider>) {}

  complete(input: CompletionInput): Promise<CompletionResult> {
    return this.pick(input).complete(input);
  }

  stream(input: CompletionInput): AsyncIterable<string> {
    return this.pick(input).stream(input);
  }

  private pick(input: CompletionInput): LLMProvider {
    // Without a task type, prefer the more capable model over a wrong answer.
    const task = input.task ?? "reasoning";
    console.log(`[Model seçimi]: ${task}`);
    return this.providers[task];
  }
}
