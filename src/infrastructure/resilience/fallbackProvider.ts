import type { LLMProvider, CompletionInput, CompletionResult } from "../../application/ports/llmProvider.js";
import { isRetryable, withRetry } from "./retry.js";
import { withTimeout } from "./timeout.js";
import { ProviderTimeoutError, ProviderUnavailableError, StreamInterruptedError, describeError } from "../../application/errors.js";

// Time limit for one call. For streams, it applies to the first chunk and to every gap between chunks,
// not to the whole answer, so a long answer that keeps arriving isn't cut off.
// In the evals, the fast model nearly always answered within 6s, and within 10s when it thought longer.
const ATTEMPT_TIMEOUT_MS = 12_000;

// Time limit for all providers together, until the answer (for streams: its first chunk) arrives.
// The last provider may use whatever is left of it: nothing comes after it, so stopping it earlier gains nothing.
const TOTAL_TIMEOUT_MS = 30_000;

// Moves to the next provider if the primary provider still fails after retries.
// A provider listed twice gets a second chance only after a timeout: after any other error, it was already retried.
export class FallbackProvider implements LLMProvider {
  readonly name = "fallback";
  private readonly timeoutMs: number;
  private readonly totalTimeoutMs: number;

  constructor(
    private readonly providers: LLMProvider[],
    options: { timeoutMs?: number; totalTimeoutMs?: number } = {}
  ) {
    if (providers.length === 0) {
      throw new Error("FallbackProvider en az bir provider gerektirir.");
    }
    this.timeoutMs = options.timeoutMs ?? ATTEMPT_TIMEOUT_MS;
    this.totalTimeoutMs = options.totalTimeoutMs ?? TOTAL_TIMEOUT_MS;
  }

  async complete(input: CompletionInput): Promise<CompletionResult> {
    let lastError: unknown;
    const failed = new Set<LLMProvider>();
    const deadline = performance.now() + this.totalTimeoutMs;

    for (const [i, provider] of this.providers.entries()) {
      if (failed.has(provider)) continue;
      try {
        console.log(`[Fallback] Deneniyor: ${provider.name}`);
        return await withRetry(() =>
          withTimeout(this.timeLimit(i, deadline), (signal) => provider.complete({ ...input, signal }))
        );
      } catch (err) {
        lastError = err;
        if (this.isOutOfTime(err)) break;
        if (!(err instanceof ProviderTimeoutError)) failed.add(provider);
        console.log(`[Fallback] ${provider.name} başarısız, sıradakine geçiliyor.`);
      }
    }

    throw new AllProvidersFailedError(lastError);
  }

  // Retry and fallback apply only until the first chunk arrives. After that, switching
  // providers would repeat or mix text, so a mid-stream error is passed to the caller:
  // as StreamInterruptedError when asking again may help.
  async *stream(input: CompletionInput): AsyncIterable<string> {
    let lastError: unknown;
    const failed = new Set<LLMProvider>();
    const deadline = performance.now() + this.totalTimeoutMs;

    for (const [i, provider] of this.providers.entries()) {
      if (failed.has(provider)) continue;
      let opened: Awaited<ReturnType<FallbackProvider["openStream"]>>;
      try {
        console.log(`[Fallback] Deneniyor (stream): ${provider.name}`);
        opened = await withRetry(() => this.openStream(provider, input, this.timeLimit(i, deadline)));
      } catch (err) {
        lastError = err;
        if (this.isOutOfTime(err)) break;
        if (!(err instanceof ProviderTimeoutError)) failed.add(provider);
        console.log(`[Fallback] ${provider.name} başarısız, sıradakine geçiliyor.`);
        continue;
      }

      const { iterator, first, controller } = opened;
      let timedOut = false;
      try {
        if (first.done) return;
        yield first.value;
        for (
          let next = await this.nextChunk(iterator, controller, this.timeoutMs);
          !next.done;
          next = await this.nextChunk(iterator, controller, this.timeoutMs)
        ) {
          yield next.value;
        }
        return;
      } catch (err) {
        timedOut = err instanceof ProviderTimeoutError;
        throw isRetryable(err) ? new StreamInterruptedError(err) : err;
      } finally {
        // If the caller stops early (e.g. the client disconnected) or a chunk timed out, stop the
        // provider's request too, so the model stops generating tokens nobody will read.
        controller.abort();
        if (timedOut) {
          // The timed-out read may never settle if the provider ignores the signal; don't wait for it.
          void Promise.resolve(iterator.return?.()).catch(() => {});
        } else {
          await iterator.return?.();
        }
      }
    }

    throw new AllProvidersFailedError(lastError);
  }

  // How long the next call may take. Throws when no time is left, so no request is sent for nothing.
  private timeLimit(index: number, deadline: number): number {
    const left = Math.ceil(deadline - performance.now());
    if (left <= 0) throw new ProviderTimeoutError(this.totalTimeoutMs);
    const isLast = index === this.providers.length - 1;
    return isLast ? left : Math.min(this.timeoutMs, left);
  }

  // Whether a call ended because of the total limit. The clock alone can't tell: a timer may fire a few
  // milliseconds early, and the next provider would get a request with no time to answer it.
  private isOutOfTime(err: unknown): boolean {
    return err instanceof ProviderTimeoutError && err.timeoutMs !== this.timeoutMs;
  }

  // Starts a stream and waits for its first chunk, so connection errors and timeouts surface here.
  private async openStream(provider: LLMProvider, input: CompletionInput, timeoutMs: number) {
    const controller = new AbortController();
    const iterator = provider.stream({ ...input, signal: controller.signal })[Symbol.asyncIterator]();
    const first = await this.nextChunk(iterator, controller, timeoutMs);
    return { iterator, first, controller };
  }

  private nextChunk(iterator: AsyncIterator<string>, controller: AbortController, timeoutMs: number) {
    return withTimeout(timeoutMs, () => iterator.next(), controller);
  }
}

// Thrown when every provider failed, so callers can tell "LLM unavailable" apart from bugs.
export class AllProvidersFailedError extends ProviderUnavailableError {
  constructor(lastError: unknown) {
    super(`Tüm provider'lar başarısız oldu. Son hata: ${describeError(lastError)}`, lastError);
    this.name = "AllProvidersFailedError";
  }
}
