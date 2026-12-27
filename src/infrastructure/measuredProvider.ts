import type { CompletionInput, CompletionResult, LLMProvider, TokenUsage } from "../application/ports/llmProvider.js";

// One request to a model. Holds no text of the question or the answer.
export interface ModelCall {
  model: string;
  // cancelled: the caller stopped reading, e.g. because the client disconnected.
  status: "ok" | "failed" | "cancelled";
  seconds: number;
  firstChunkSeconds?: number; // streams only: how long until the first text
  usage?: TokenUsage; // missing if the provider reported none, e.g. because the request failed
}

// Measures every request to the wrapped provider and reports it to `onCall`.
// Wrap each model itself, not the FallbackProvider around it: that way retries and the fallback model
// are measured as separate requests, each under its own name.
export class MeasuredProvider implements LLMProvider {
  readonly name: string;

  constructor(
    private readonly inner: LLMProvider,
    private readonly onCall: (call: ModelCall) => void
  ) {
    this.name = inner.name;
  }

  async complete(input: CompletionInput): Promise<CompletionResult> {
    const call = this.start(input);
    try {
      const result = await this.inner.complete(call.input);
      call.finish("ok");
      return result;
    } catch (err) {
      call.finish("failed");
      throw err;
    }
  }

  async *stream(input: CompletionInput): AsyncIterable<string> {
    const call = this.start(input);
    // Stays like this if the caller closes the stream early: then only `finally` runs.
    let status: ModelCall["status"] = "cancelled";
    try {
      for await (const text of this.inner.stream(call.input)) {
        call.chunkArrived();
        yield text;
      }
      status = "ok";
    } catch (err) {
      status = "failed";
      throw err;
    } finally {
      call.finish(status);
    }
  }

  private start(input: CompletionInput) {
    const startedAt = performance.now();
    const elapsed = () => (performance.now() - startedAt) / 1000;
    let usage: TokenUsage | undefined;
    let firstChunkSeconds: number | undefined;

    return {
      input: {
        ...input,
        onUsage: (reported: TokenUsage) => {
          usage = reported;
          input.onUsage?.(reported);
        },
      },
      chunkArrived: () => {
        firstChunkSeconds ??= elapsed();
      },
      finish: (status: ModelCall["status"]) =>
        this.onCall({
          model: this.name,
          status,
          seconds: elapsed(),
          ...(firstChunkSeconds !== undefined ? { firstChunkSeconds } : {}),
          ...(usage ? { usage } : {}),
        }),
    };
  }
}

const STATUS_NOTES: Record<ModelCall["status"], string> = { ok: "", failed: ", başarısız", cancelled: ", yarıda bırakıldı" };

export function logModelCall({ model, status, seconds, firstChunkSeconds, usage }: ModelCall): void {
  const firstChunk = firstChunkSeconds === undefined ? "" : ` (ilk parça ${firstChunkSeconds.toFixed(1)} sn)`;
  const tokens = usage ? `${usage.inputTokens} girdi + ${usage.outputTokens} çıktı token` : "token bilgisi yok";
  console.log(`[Ölçüm] ${model}: ${seconds.toFixed(1)} sn${firstChunk}, ${tokens}${STATUS_NOTES[status]}`);
}
