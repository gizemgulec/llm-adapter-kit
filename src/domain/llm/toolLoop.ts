// src/domain/llm/toolLoop.ts
import type { CompletionInput, LLMProvider, Message, ToolCall } from "./llmProvider.js";

export const MAX_TURNS = 4;

// Thrown when the model keeps calling tools instead of answering.
export class ToolLoopLimitError extends Error {
  constructor() {
    super("Araç çağrıları beklenen tur sayısında tamamlanamadı.");
    this.name = "ToolLoopLimitError";
  }
}

// The agent loop: the model gets the tool definitions and returns structured tool calls; we run them,
// send the results back, and repeat until it answers in text. Returns that answer.
// An error thrown by runTool stops the loop. To let the model react to a problem, return it as text.
export async function runToolLoop(
  provider: LLMProvider,
  input: CompletionInput,
  runTool: (call: ToolCall) => string | Promise<string>
): Promise<string> {
  const messages: Message[] = [...input.messages];

  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const response = await provider.complete({ ...input, messages });
    const toolCalls = response.toolCalls ?? [];
    if (toolCalls.length === 0) return response.text.trim();

    messages.push({ role: "assistant", content: response.text, toolCalls });

    // Calls of the same turn don't depend on each other. The results keep the order of the calls.
    const results = await Promise.all(
      toolCalls.map(async (call) => {
        console.log(`[Araç çağrısı]: ${call.name}(${JSON.stringify(call.args)})`);
        return runTool(call);
      })
    );
    toolCalls.forEach((call, i) => {
      messages.push({
        role: "tool",
        name: call.name,
        content: results[i] ?? "",
        ...(call.id ? { toolCallId: call.id } : {}),
      });
    });
  }

  throw new ToolLoopLimitError();
}
