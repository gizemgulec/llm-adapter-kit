import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { LLMProvider } from "../src/application/ports/llmProvider.js";
import { MeasuredProvider, logModelCall, type ModelCall } from "../src/infrastructure/measuredProvider.js";
import { FallbackProvider } from "../src/infrastructure/resilience/fallbackProvider.js";
import { collect, hangingProvider, httpError, scriptedProvider, silenceLogs, streamingProvider } from "./helpers.js";

const input = { messages: [{ role: "user" as const, content: "Soru" }] };

// Reports its tokens the way Gemini does: a stream repeats them with every chunk.
const reportingProvider: LLMProvider = {
  name: "reporting",
  async complete({ onUsage }) {
    onUsage?.({ inputTokens: 100, outputTokens: 20 });
    return { text: "cevap" };
  },
  async *stream({ onUsage }) {
    onUsage?.({ inputTokens: 100, outputTokens: 5 });
    yield "ce";
    onUsage?.({ inputTokens: 100, outputTokens: 20 });
    yield "vap";
  },
};

describe("MeasuredProvider", () => {
  let calls: ModelCall[];
  const measured = (inner: LLMProvider) => new MeasuredProvider(inner, (call) => calls.push(call));

  beforeEach(() => {
    calls = [];
    silenceLogs();
  });

  it("reports model, time and tokens of a completion", async () => {
    assert.deepEqual(await measured(reportingProvider).complete(input), { text: "cevap" });

    assert.equal(calls.length, 1);
    const { seconds, ...rest } = calls[0]!;
    assert.ok(seconds >= 0);
    assert.deepEqual(rest, { model: "reporting", status: "ok", usage: { inputTokens: 100, outputTokens: 20 } });
  });

  it("reports the last token count of a stream and the time until its first chunk", async () => {
    assert.deepEqual(await collect(measured(reportingProvider).stream(input)), ["ce", "vap"]);

    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.status, "ok");
    assert.deepEqual(calls[0]!.usage, { inputTokens: 100, outputTokens: 20 });
    assert.ok(calls[0]!.firstChunkSeconds! <= calls[0]!.seconds);
  });

  it("still tells the caller about the tokens", async () => {
    const onUsage = mock.fn();
    await measured(reportingProvider).complete({ ...input, onUsage });
    assert.deepEqual(onUsage.mock.calls[0]?.arguments, [{ inputTokens: 100, outputTokens: 20 }]);
  });

  it("reports a failed request and passes the error on", async () => {
    const error = httpError(400);
    await assert.rejects(measured(scriptedProvider("a", [error])).complete(input), error);
    const cutOff = streamingProvider("b", ["bir", "iki"], { failAfter: { count: 1, error } });
    await assert.rejects(collect(measured(cutOff).stream(input)), error);

    assert.deepEqual(calls.map(({ model, status }) => ({ model, status })), [
      { model: "a", status: "failed" },
      { model: "b", status: "failed" },
    ]);
    assert.equal(calls[0]!.usage, undefined);
  });

  it("reports a stream the caller stops reading as cancelled, and closes it", async () => {
    const inner = streamingProvider("a", ["bir", "iki"]);
    for await (const _ of measured(inner).stream(input)) break;

    assert.deepEqual(calls.map((call) => call.status), ["cancelled"]);
    assert.ok(inner.closed());
  });

  it("measures the failed model and its fallback as separate requests", async () => {
    const provider = new FallbackProvider([
      measured(scriptedProvider("first", [httpError(400)])),
      measured(reportingProvider),
    ]);
    await collect(provider.stream(input));

    assert.deepEqual(calls.map(({ model, status }) => ({ model, status })), [
      { model: "first", status: "failed" },
      { model: "reporting", status: "ok" },
    ]);
  });

  it("reports a request that timed out as failed", async () => {
    const provider = new FallbackProvider([measured(hangingProvider("slow")), measured(reportingProvider)], { timeoutMs: 5 });
    await provider.complete(input);
    assert.deepEqual(calls.map(({ model, status }) => ({ model, status })), [
      { model: "slow", status: "failed" },
      { model: "reporting", status: "ok" },
    ]);
  });
});

describe("logModelCall", () => {
  it("writes one line per request", () => {
    const log = mock.method(console, "log", () => {});
    logModelCall({ model: "m", status: "ok", seconds: 2.34, firstChunkSeconds: 1.06, usage: { inputTokens: 900, outputTokens: 80 } });
    logModelCall({ model: "m", status: "failed", seconds: 30 });
    assert.deepEqual(log.mock.calls.map((call) => call.arguments[0]), [
      "[Ölçüm] m: 2.3 sn (ilk parça 1.1 sn), 900 girdi + 80 çıktı token",
      "[Ölçüm] m: 30.0 sn, token bilgisi yok, başarısız",
    ]);
  });
});
