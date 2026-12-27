// eval/modelSummary.ts — sums up the measured requests per model, so the models can be compared.
import type { ModelCall } from "../src/infrastructure/measuredProvider.js";

export interface ModelSummary {
  model: string;
  requests: number;
  unsuccessful: number;
  // Medians of the successful requests: a single slow one would distort an average.
  medianSeconds?: number;
  medianFirstChunkSeconds?: number;
  medianInputTokens?: number;
  medianOutputTokens?: number;
  totalTokens: number; // of all requests that reported their tokens
}

export function totalTokens(calls: ModelCall[]): number {
  return calls.reduce((sum, { usage }) => sum + (usage ? usage.inputTokens + usage.outputTokens : 0), 0);
}

export function summarizeByModel(calls: ModelCall[]): ModelSummary[] {
  return [...new Set(calls.map((call) => call.model))].sort().map((model) => {
    const own = calls.filter((call) => call.model === model);
    const ok = own.filter((call) => call.status === "ok");
    return {
      model,
      requests: own.length,
      unsuccessful: own.length - ok.length,
      ...withMedian("medianSeconds", ok.map((call) => call.seconds)),
      ...withMedian("medianFirstChunkSeconds", ok.map((call) => call.firstChunkSeconds)),
      ...withMedian("medianInputTokens", ok.map((call) => call.usage?.inputTokens)),
      ...withMedian("medianOutputTokens", ok.map((call) => call.usage?.outputTokens)),
      totalTokens: totalTokens(own),
    };
  });
}

export function formatSummary(summary: ModelSummary): string {
  const seconds = (value?: number) => (value === undefined ? "-" : `${value.toFixed(1)} sn`);
  const tokens = (value?: number) => (value === undefined ? "-" : String(Math.round(value)));
  return (
    `${summary.model}: ${summary.requests} istek (${summary.unsuccessful} başarısız), ` +
    `ortanca süre ${seconds(summary.medianSeconds)}, ilk parça ${seconds(summary.medianFirstChunkSeconds)}, ` +
    `ortanca token ${tokens(summary.medianInputTokens)} girdi + ${tokens(summary.medianOutputTokens)} çıktı, ` +
    `toplam ${summary.totalTokens} token`
  );
}

function withMedian<Key extends string>(key: Key, values: (number | undefined)[]): { [K in Key]?: number } {
  const sorted = values.filter((value) => value !== undefined).sort((a, b) => a - b);
  const upper = sorted[Math.floor(sorted.length / 2)];
  const lower = sorted[Math.floor((sorted.length - 1) / 2)];
  if (upper === undefined || lower === undefined) return {};
  return { [key]: (lower + upper) / 2 } as { [K in Key]?: number };
}
