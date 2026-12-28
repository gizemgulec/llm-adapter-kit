// eval/compare.ts — asks the models of both task types the same difficult questions, to see
// whether the slower one ("reasoning") is worth it.
// Usage: npm run eval:compare          the questions below
//        npm run eval:compare -- zor kasko-dar   only those whose id contains one of these
//        npm run eval:compare -- -v    also show the correct answers and the logs
//
// Each model answers alone, without a fallback, but with the same retries as in the app and its total time limit (30s).
// "cevap alınamadı" says nothing about a model's answers: often its daily quota is used up.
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
// Both use the same Gemini model, which allows about 15 requests per minute on the free tier.
const START_INTERVAL_MS = 9_000;

const apiKey = requireApiKey();
const verbose = process.argv.includes("-v");
const filters = process.argv.slice(2).filter((arg) => arg !== "-v");
const ids = DIFFICULT.filter((id) => filters.length === 0 || filters.some((filter) => id.includes(filter)));
if (ids.length === 0) throw new Error(`${filters.join(", ")} ile eşleşen soru yok.`);
const selected = ids.map((id) => {
  const testCase = cases.find((candidate) => candidate.id === id);
  if (!testCase) throw new Error(`Soru yok: ${id}`);
  return testCase;
});

async function askAll(model: TaskType): Promise<Result[]> {
  const runCase = createRunner(apiKey, { verbose, onlyModel: model });
  const waitForTurn = createPacer();
  return Promise.all(
    selected.map(async (testCase) => {
      await waitForTurn(START_INTERVAL_MS);
      const result = await runCase(testCase);
      print(`${ICONS[result.status]} ${model} ${result.id} (${result.seconds.toFixed(1)} sn, ${totalTokens(result.calls)} token)`);
      for (const line of result.details) print(`     ${line}`);
      return result;
    })
  );
}

const [cheap, reasoning] = await Promise.all([askAll("cheap"), askAll("reasoning")]);

print("\nSoru: cheap | reasoning");
const cell = (result?: Result) => (result ? `${ICONS[result.status]} ${result.seconds.toFixed(1)} sn` : "-");
selected.forEach(({ id }, i) => print(`${id}: ${cell(cheap[i])} | ${cell(reasoning[i])}`));

print("");
for (const results of [cheap, reasoning]) {
  for (const summary of summarizeByModel(results.flatMap((result) => result.calls))) {
    print(`${formatSummary(summary)}\n  ${formatScore(results)}`);
  }
}
