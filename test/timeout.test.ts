import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTimeout } from "../src/infrastructure/resilience/timeout.js";
import { withRetry } from "../src/infrastructure/resilience/retry.js";
import { ProviderTimeoutError, ProviderUnavailableError } from "../src/application/errors.js";
import { AllProvidersFailedError, FallbackProvider } from "../src/infrastructure/resilience/fallbackProvider.js";
import { ResilientEmbeddingProvider } from "../src/infrastructure/resilience/resilientEmbeddingProvider.js";
import type { LLMProvider } from "../src/application/ports/llmProvider.js";
import { collect, hangingProvider, httpError, scriptedProvider, silenceLogs, streamingProvider } from "./helpers.js";

silenceLogs();

const input = { messages: [{ role: "user" as const, content: "soru" }] };
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("withTimeout", () => {
  it("returns the result when it arrives in time", async () => {
    assert.equal(await withTimeout(50, async () => "ok"), "ok");
  });

  it("rejects with ProviderTimeoutError and aborts the signal when the limit passes", async () => {
    let signal: AbortSignal | undefined;
    await assert.rejects(
      withTimeout(20, (s) => {
        signal = s;
        return new Promise(() => {}); // never settles
      }),
      (err) => err instanceof ProviderTimeoutError && err instanceof ProviderUnavailableError
    );
    assert.ok(signal?.aborted);
  });

  it("is not retried", async () => {
    let calls = 0;
    await assert.rejects(
      withRetry(() => {
        calls++;
        return withTimeout(10, () => new Promise(() => {}));
      }, 3, 1),
      ProviderTimeoutError
    );
    assert.equal(calls, 1);
  });
});

describe("FallbackProvider timeouts", () => {
  it("cancels a hung complete() and falls back to the next provider", async () => {
    const hung = hangingProvider("hung");
    const backup = scriptedProvider("backup", [{ text: "yedek" }]);
    const result = await new FallbackProvider([hung, backup], { timeoutMs: 20 }).complete(input);
    assert.equal(result.text, "yedek");
    assert.ok(hung.aborted(), "the hung request was cancelled");
  });

  it("falls back when a stream sends no first chunk in time", async () => {
    const hung = hangingProvider("hung");
    const chunks = await collect(
      new FallbackProvider([hung, streamingProvider("backup", ["ok"])], { timeoutMs: 20 }).stream(input)
    );
    assert.deepEqual(chunks, ["ok"]);
    assert.ok(hung.aborted());
  });

  it("asks a provider listed twice again after a timeout", async () => {
    let calls = 0;
    const hangsOnce: LLMProvider = {
      name: "hangsOnce",
      complete: () => (++calls === 1 ? new Promise(() => {}) : Promise.resolve({ text: "ikinci" })),
      async *stream() {
        if (++calls === 1) await new Promise(() => {});
        yield "ikinci";
      },
    };
    const lastResort = streamingProvider("lastResort", ["yedek"]);
    const chain = () => new FallbackProvider([hangsOnce, hangsOnce, lastResort], { timeoutMs: 20 });
    assert.equal((await chain().complete(input)).text, "ikinci");
    calls = 0;
    assert.deepEqual(await collect(chain().stream(input)), ["ikinci"]);
    assert.equal(lastResort.calls(), 0);
  });

  it("skips a provider listed twice after any other error", async () => {
    const chain = () => {
      const broken = scriptedProvider("broken", [httpError(400)]);
      const backup = scriptedProvider("backup", [{ text: "yedek" }]);
      return { broken, provider: new FallbackProvider([broken, broken, backup]) };
    };
    const whole = chain();
    assert.equal((await whole.provider.complete(input)).text, "yedek");
    assert.equal(whole.broken.inputs.length, 1);
    const streamed = chain();
    assert.deepEqual(await collect(streamed.provider.stream(input)), ["yedek"]);
    assert.equal(streamed.broken.inputs.length, 1);
  });

  it("gives the last provider the time that is left, not only the limit per call", async () => {
    const slow: LLMProvider = {
      name: "slow",
      complete: async () => (await delay(60), { text: "geç" }),
      async *stream() {
        await delay(60);
        yield "geç";
      },
    };
    const chain = () => new FallbackProvider([hangingProvider("hung"), slow], { timeoutMs: 20, totalTimeoutMs: 1000 });
    assert.equal((await chain().complete(input)).text, "geç");
    assert.deepEqual(await collect(chain().stream(input)), ["geç"]);
  });

  it("stops at the total limit and doesn't ask the providers after it", async () => {
    const run = async (ask: (provider: FallbackProvider) => Promise<unknown>) => {
      const never = scriptedProvider("never", [{ text: "x" }]);
      const hung = [hangingProvider("a"), hangingProvider("b"), hangingProvider("c")];
      const provider = new FallbackProvider([...hung, never], { timeoutMs: 200, totalTimeoutMs: 300 });
      await assert.rejects(ask(provider), AllProvidersFailedError);
      assert.ok(hung[1]?.aborted());
      assert.equal(hung[2]?.aborted(), false, "no time was left to ask it");
      assert.equal(never.inputs.length, 0);
    };
    await run((provider) => provider.complete(input));
    await run((provider) => collect(provider.stream(input)));
  });

  it("times out when a stream stalls between chunks, without falling back", async () => {
    let aborted = false;
    const stalls: LLMProvider = {
      name: "stalls",
      complete: async () => ({ text: "" }),
      async *stream(input) {
        yield "ilk ";
        await new Promise((_, reject) =>
          input.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(input.signal?.reason);
          })
        );
      },
    };
    const backup = streamingProvider("backup", ["x"]);
    const received: string[] = [];
    await assert.rejects(
      (async () => {
        for await (const chunk of new FallbackProvider([stalls, backup], { timeoutMs: 20 }).stream(input)) {
          received.push(chunk);
        }
      })(),
      ProviderTimeoutError
    );
    assert.deepEqual(received, ["ilk "]);
    assert.ok(aborted, "the stalled request was cancelled");
    assert.equal(backup.calls(), 0);
  });

  it("doesn't cut off a long answer whose chunks keep arriving", async () => {
    const slowButSteady: LLMProvider = {
      name: "steady",
      complete: async () => ({ text: "" }),
      async *stream() {
        for (const chunk of ["a", "b", "c", "d"]) {
          await delay(15); // each gap is under the limit; the whole answer (~60ms) is over it
          yield chunk;
        }
      },
    };
    const chunks = await collect(new FallbackProvider([slowButSteady], { timeoutMs: 30 }).stream(input));
    assert.deepEqual(chunks, ["a", "b", "c", "d"]);
  });

  it("aborts the provider's request when the caller stops reading", async () => {
    let signal: AbortSignal | undefined;
    const provider: LLMProvider = {
      name: "p",
      complete: async () => ({ text: "" }),
      async *stream(input) {
        signal = input.signal;
        yield* ["a", "b", "c"];
      },
    };
    for await (const chunk of new FallbackProvider([provider]).stream(input)) {
      if (chunk === "a") break;
    }
    assert.ok(signal?.aborted);
  });
});

describe("ResilientEmbeddingProvider timeouts", () => {
  it("throws ProviderUnavailableError when embedding hangs, and cancels the request", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const embedder = new ResilientEmbeddingProvider(
      {
        name: "hung",
        embed: (_text, _purpose, signal) => {
          signals.push(signal);
          return new Promise(() => {});
        },
      },
      { timeoutMs: 20 }
    );
    await assert.rejects(embedder.embed("q", "question"), ProviderUnavailableError);
    assert.equal(signals.length, 1); // a timeout isn't retried
    assert.ok(signals[0]?.aborted);
  });
});
