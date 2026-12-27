import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatSummary, summarizeByModel } from "../eval/modelSummary.js";
import type { ModelCall } from "../src/infrastructure/measuredProvider.js";

const ok = (model: string, seconds: number, inputTokens: number, outputTokens: number): ModelCall => ({
  model,
  status: "ok",
  seconds,
  usage: { inputTokens, outputTokens },
});

describe("summarizeByModel", () => {
  it("uses the medians of the successful requests, per model", () => {
    const summaries = summarizeByModel([
      ok("lite", 1, 100, 10),
      ok("lite", 3, 300, 30),
      ok("flash", 5, 200, 50),
      ok("lite", 90, 200, 20),
      { model: "lite", status: "failed", seconds: 30 },
    ]);
    assert.deepEqual(summaries, [
      { model: "flash", requests: 1, unsuccessful: 0, medianSeconds: 5, medianInputTokens: 200, medianOutputTokens: 50, totalTokens: 250 },
      { model: "lite", requests: 4, unsuccessful: 1, medianSeconds: 3, medianInputTokens: 200, medianOutputTokens: 20, totalTokens: 660 },
    ]);
  });

  it("takes the middle of the two values around the median", () => {
    assert.equal(summarizeByModel([ok("m", 1, 0, 0), ok("m", 2, 0, 0)])[0]?.medianSeconds, 1.5);
  });

  it("shows a model without a successful request", () => {
    const [summary] = summarizeByModel([{ model: "m", status: "failed", seconds: 30 }]);
    assert.equal(
      formatSummary(summary!),
      "m: 1 istek (1 başarısız), ortanca süre -, ilk parça -, ortanca token - girdi + - çıktı, toplam 0 token"
    );
  });
});
