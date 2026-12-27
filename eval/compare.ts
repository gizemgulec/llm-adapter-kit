// eval/compare.ts — asks both models the same difficult questions, to see whether the stronger one is worth it.
// Usage: npm run eval:compare          the questions below
//        npm run eval:compare -- -v    also show the correct answers and the logs
//
// Each model answers alone, without a fallback, but with the same retries and time limit as in the app.
// Uses at least one of the 20 free gemini-3.6-flash requests per day for each question. Once they are used up, the
// stronger model shows only "cevap alınamadı", which says nothing about its answers: compare on a fresh quota.
import type { TaskType } from "../src/application/ports/llmProvider.js";
import { requireApiKey } from "../src/config.js";
import { cases } from "./cases.js";
import { formatSummary, summarizeByModel, totalTokens } from "./modelSummary.js";
import { ICONS, createPacer, createRunner, formatScore, print, type Result } from "./runner.js";

// Comparisons, situations with several conditions, and follow-ups that depend on the conversation.
const DIFFICULT = [
  "kasko-dar-tam",
  "zor-sure-gecti",
  "zor-bildirim-fark",
  "zor-alkol-iki-sigorta",
  "zor-calinma-bulundu",
  "takip-diger-odeme",
  "takip-zincir",
  "takip-karsi-taraf",
];
// The free tier allows about 15 requests per minute to the cheap model and 5 to the stronger one.
const START_INTERVAL_MS: Record<TaskType, number> = { cheap: 4_500, reasoning: 13_000 };

const apiKey = requireApiKey();
const verbose = process.argv.includes("-v");
const selected = DIFFICULT.map((id) => {
  const testCase = cases.find((candidate) => candidate.id === id);
  if (!testCase) throw new Error(`Soru yok: ${id}`);
  return testCase;
});

async function askAll(model: TaskType): Promise<Result[]> {
  const runCase = createRunner(apiKey, { verbose, onlyModel: model });
  const waitForTurn = createPacer();
  return Promise.all(
    selected.map(async (testCase) => {
      await waitForTurn(START_INTERVAL_MS[model]);
      const result = await runCase(testCase);
      print(`${ICONS[result.status]} ${model} ${result.id} (${result.seconds.toFixed(1)} sn, ${totalTokens(result.calls)} token)`);
      for (const line of result.details) print(`     ${line}`);
      return result;
    })
  );
}

const [cheap, reasoning] = await Promise.all([askAll("cheap"), askAll("reasoning")]);

print("\nSoru: hızlı model | güçlü model");
const cell = (result?: Result) => (result ? `${ICONS[result.status]} ${result.seconds.toFixed(1)} sn` : "-");
selected.forEach(({ id }, i) => print(`${id}: ${cell(cheap[i])} | ${cell(reasoning[i])}`));

print("");
for (const results of [cheap, reasoning]) {
  for (const summary of summarizeByModel(results.flatMap((result) => result.calls))) {
    print(`${formatSummary(summary)}\n  ${formatScore(results)}`);
  }
}
