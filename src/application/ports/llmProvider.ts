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

// How demanding a request is. TaskRouter uses it to choose the model.
export type TaskType = "cheap" | "reasoning";

// How many tokens a request used, as counted by the provider.
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number; // including the model's hidden "thinking", which is billed as output
}

// Input for a completion request
export interface CompletionInput {
  system?: string;
  messages: Message[];
  tools?: ToolDefinition[];
  // A hint for TaskRouter; adapters ignore it.
  task?: TaskType;
  // Cancels the request (e.g. on timeout). Adapters should pass it to their HTTP call.
  signal?: AbortSignal;
  // Called with the tokens used so far. Streams can report several times; the last one counts.
  // A callback rather than part of the result, because a stream yields only text.
  onUsage?: (usage: TokenUsage) => void;
}

// Output of a completion request
export interface CompletionResult {
  text: string;
  // Present only when the model asked to call one or more tools.
  toolCalls?: ToolCall[];
}

// The only thing the application layer knows about a language model.
// It does not know which provider is in use; this is the heart of the adapter pattern.
export interface LLMProvider {
  readonly name: string;
  complete(input: CompletionInput): Promise<CompletionResult>;
  // Streams the text answer chunk by chunk. Text only: tool calls are not streamed,
  // so use complete() for tool-calling flows.
  stream(input: CompletionInput): AsyncIterable<string>;
}
