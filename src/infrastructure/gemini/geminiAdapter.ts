import {
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentParameters,
  type GenerateContentResponseUsageMetadata,
  type Part,
} from "@google/genai";
import type {
  LLMProvider,
  CompletionInput,
  CompletionResult,
  Message,
  TokenUsage,
  ToolCall,
} from "../../application/ports/llmProvider.js";

// How much a model thinks before it answers. More can mean better answers, but also a longer wait and more tokens.
export type GeminiThinking = "minimal" | "low" | "medium" | "high";

const THINKING_LEVELS: Record<GeminiThinking, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

// An adapter that maps Gemini to our common LLMProvider interface.
export class GeminiAdapter implements LLMProvider {
  readonly name: string;
  private readonly client: GoogleGenAI;
  private readonly model: string;

  // Without `thinking`, the model's own default applies.
  constructor(
    apiKey: string,
    model: string,
    private readonly thinking?: GeminiThinking
  ) {
    this.client = new GoogleGenAI({ apiKey });
    this.model = model;
    // Shown in the logs and measurements.
    this.name = thinking ? `${model} (${thinking})` : model;
  }

  async complete(input: CompletionInput): Promise<CompletionResult> {
    const response = await this.client.models.generateContent(this.buildRequest(input));
    reportUsage(input, response.usageMetadata);

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const text = textFromParts(parts);

    const toolCalls: ToolCall[] = parts.flatMap((part) => {
      const call = part.functionCall;
      if (!call?.name) return [];
      return [
        {
          name: call.name,
          args: call.args ?? {},
          ...(call.id ? { id: call.id } : {}),
          ...(part.thoughtSignature ? { providerMetadata: part.thoughtSignature } : {}),
        },
      ];
    });

    return {
      text,
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
    };
  }

  async *stream(input: CompletionInput): AsyncIterable<string> {
    const chunks = await this.client.models.generateContentStream(this.buildRequest(input));
    for await (const chunk of chunks) {
      reportUsage(input, chunk.usageMetadata);
      const text = textFromParts(chunk.candidates?.[0]?.content?.parts ?? []);
      if (text) yield text;
    }
  }

  // Public for tests.
  buildRequest(input: CompletionInput): GenerateContentParameters {
    const config = {
      ...(input.system ? { systemInstruction: input.system } : {}),
      ...(this.thinking ? { thinkingConfig: { thinkingLevel: THINKING_LEVELS[this.thinking] } } : {}),
      ...(input.signal ? { abortSignal: input.signal } : {}),
      ...(input.tools?.length
        ? {
            tools: [
              {
                functionDeclarations: input.tools.map((tool) => ({
                  name: tool.name,
                  description: tool.description,
                  parametersJsonSchema: tool.parameters,
                })),
              },
            ],
          }
        : {}),
    };

    return {
      model: this.model,
      contents: toGeminiContents(input.messages),
      config,
    };
  }
}

function reportUsage(input: CompletionInput, metadata: GenerateContentResponseUsageMetadata | undefined): void {
  if (metadata) input.onUsage?.(toTokenUsage(metadata));
}

// Exported for tests.
export function toTokenUsage(metadata: GenerateContentResponseUsageMetadata): TokenUsage {
  return {
    inputTokens: metadata.promptTokenCount ?? 0,
    outputTokens: (metadata.candidatesTokenCount ?? 0) + (metadata.thoughtsTokenCount ?? 0),
  };
}

// Joins the visible text of a response, skipping the model's internal "thought" parts.
function textFromParts(parts: Part[]): string {
  return parts
    .filter((part) => part.text && !part.thought)
    .map((part) => part.text)
    .join("");
}

// Converts our provider-neutral history into Gemini's format.
// Exported for tests.
export function toGeminiContents(messages: Message[]): Content[] {
  const contents: Content[] = [];

  for (const message of messages) {
    const { role, parts } = toGeminiTurn(message);

    // Merge consecutive turns with the same role (e.g. results of parallel tool calls).
    const previous = contents.at(-1);
    if (previous?.role === role) {
      previous.parts = [...(previous.parts ?? []), ...parts];
    } else {
      contents.push({ role, parts });
    }
  }

  return contents;
}

function toGeminiTurn(message: Message): { role: "user" | "model"; parts: Part[] } {
  switch (message.role) {
    case "user":
      return { role: "user", parts: [{ text: message.content }] };

    case "assistant": {
      const parts: Part[] = message.content ? [{ text: message.content }] : [];
      for (const call of message.toolCalls ?? []) {
        parts.push({
          functionCall: { name: call.name, args: call.args, ...(call.id ? { id: call.id } : {}) },
          // Gemini requires the thought signature to be returned with the call it came with.
          ...(call.providerMetadata ? { thoughtSignature: call.providerMetadata } : {}),
        });
      }
      return { role: "model", parts };
    }

    case "tool":
      // Gemini expects tool results as functionResponse parts in a user turn.
      return {
        role: "user",
        parts: [
          {
            functionResponse: {
              name: message.name,
              response: { result: message.content },
              ...(message.toolCallId ? { id: message.toolCallId } : {}),
            },
          },
        ],
      };
  }
}
