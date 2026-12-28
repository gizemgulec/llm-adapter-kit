// eval/run.ts — asks the real pipeline every case and reports which answers are wrong.
// Usage: npm run eval            all cases
//        npm run eval -- takip   only cases whose id contains "takip"
//        npm run eval -- -v      also show the correct answers and the logs
//
// Uses real Gemini quota: a full run takes about 70 of the 500 free requests per day, which the deployed server
// shares if it has the same key. Running it repeatedly also hits the per-minute limits and shows up as "error".
import { requireApiKey } from "../src/config.js";
import { cases } from "./cases.js";
import { formatSummary, summarizeByModel, totalTokens } from "./modelSummary.js";
import { ICONS, createPacer, createRunner, formatScore, print, type Result } from "./runner.js";

const CONCURRENCY = 4;
// The free tier allows about 15 flash-lite requests per minute; a faster run would report errors.
const START_INTERVAL_MS = 4_500;
// A question about a policy takes 2 or 3 requests: one per turn of the agent.
const POLICY_CASE_INTERVAL_MS = 3 * START_INTERVAL_MS;

const apiKey = requireApiKey();

const args = process.argv.slice(2);
const verbose = args.includes("-v");
const filter = args.find((arg) => arg !== "-v") ?? "";
const selected = cases.filter((testCase) => testCase.id.includes(filter));
if (selected.length === 0) throw new Error(`"${filter}" ile eşleşen soru yok.`);

const runCase = createRunner(apiKey, { verbose });
const results: Result[] = [];
const queue = [...selected];
const waitForTurn = createPacer();
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await waitForTurn(next.policyId ? POLICY_CASE_INTERVAL_MS : START_INTERVAL_MS);
      const result = await runCase(next);
      results.push(result);
      print(`${ICONS[result.status]} ${result.id} (${result.seconds.toFixed(1)} sn, ${totalTokens(result.calls)} token)${result.usedFallback ? " [yedek model denendi]" : ""}`);
      for (const line of result.details) print(`     ${line}`);
    }
  })
);

print(`\n${formatScore(results)}`);
for (const summary of summarizeByModel(results.flatMap((result) => result.calls))) print(formatSummary(summary));
process.exitCode = results.every((result) => result.status === "pass") ? 0 : 1;
