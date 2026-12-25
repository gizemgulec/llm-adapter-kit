// src/domain/llm/types.ts

// A tool the model may call. `parameters` is a JSON Schema object describing the arguments.
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

// A tool call requested by the model.
export interface ToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
  // Opaque provider-specific data that must be sent back unchanged in the next request
  // (e.g. Gemini's thoughtSignature). Upper layers should only pass it through.
  providerMetadata?: string;
}

// One entry in the conversation history.
export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; name: string; content: string; toolCallId?: string };

// A finished turn of an earlier exchange in a conversation (text only, no tool calls).
export type ChatTurn = { role: "user" | "assistant"; content: string };

// How demanding a request is. TaskRouter uses it to choose the model.
export type TaskType = "cheap" | "reasoning";

// Input for a completion request
export interface CompletionInput {
  system?: string;
  messages: Message[];
  tools?: ToolDefinition[];
  maxTokens?: number;
  temperature?: number;
  // A hint for TaskRouter; adapters ignore it.
  task?: TaskType;
  // Cancels the request (e.g. on timeout). Adapters should pass it to their HTTP call.
  signal?: AbortSignal;
}

// Output of a completion request
export interface CompletionResult {
  text: string;
  model: string;
  // Present only when the model asked to call one or more tools.
  toolCalls?: ToolCall[];
}

// The only interface the upper layer (UI/hook) knows about.
// It does not know which provider is in use; this is the heart of the adapter pattern.
export interface LLMProvider {
  readonly name: string;
  complete(input: CompletionInput): Promise<CompletionResult>;
  // Streams the text answer chunk by chunk. Text only: tool calls are not streamed,
  // so use complete() for tool-calling flows.
  stream(input: CompletionInput): AsyncIterable<string>;
}

// What a text is embedded for. Questions and the documents that answer them are worded differently,
// and embedding models can take that into account.
export type EmbeddingPurpose = "question" | "document";

// Turns text into a vector that represents its meaning (an embedding).
// Vectors from different models aren't comparable, so the same provider must embed
// both the documents and the questions searched against them.
export interface EmbeddingProvider {
  readonly name: string;
  embed(text: string, purpose: EmbeddingPurpose, signal?: AbortSignal): Promise<number[]>;
}
