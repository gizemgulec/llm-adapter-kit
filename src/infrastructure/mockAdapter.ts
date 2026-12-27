import type { CompletionInput, CompletionResult, LLMProvider } from "../application/ports/llmProvider.js";

// Repeats the last message instead of calling a real model, so the wiring can be tried without an API key.
// Never use it as a fallback in composition.ts: users would get its text as if it were a real answer.
export class MockAdapter implements LLMProvider {
  readonly name = "mock";

  async complete(input: CompletionInput): Promise<CompletionResult> {
    return { text: mockAnswer(input), model: this.name };
  }

  async *stream(input: CompletionInput): AsyncIterable<string> {
    yield* mockAnswer(input).split(/(?<= )/); // word by word
  }
}

function mockAnswer(input: CompletionInput): string {
  return `Mock cevap: "${input.messages.at(-1)?.content ?? ""}" mesajını aldım.`;
}
