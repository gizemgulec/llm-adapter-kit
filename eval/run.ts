// eval/run.ts — asks the real pipeline every case and reports which answers are wrong.
// Usage: npm run eval            all cases
//        npm run eval -- takip   only cases whose id contains "takip"
//        npm run eval -- -v      also show the correct answers and the logs
//
// Uses real Gemini quota. The free tier allows only 20 gemini-3.6-flash requests per day, and a full
// run needs at least 3; running it repeatedly also hits the per-minute limits and shows up as "error".
import "dotenv/config";
import { AsyncLocalStorage } from "node:async_hooks";
import { createRag } from "../server/rag.js";
import { citedSources } from "../src/domain/llm/RagPipeline.js";
import { cases, type EvalCase } from "./cases.js";
import { checkAnswer } from "./check.js";

const CONCURRENCY = 4;
// The free tier allows about 15 flash-lite requests per minute; a faster run would report errors.
const START_INTERVAL_MS = 4_500;

type Result = {
  id: string;
  status: "pass" | "fail" | "error"; // error: no answer at all (e.g. Gemini unavailable), not a wrong one
  seconds: number;
  usedFallback: boolean; // the chosen model failed or timed out, so the other one answered
  details: string[];
};

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error(".env dosyasında GEMINI_API_KEY bulunamadı.");

const args = process.argv.slice(2);
const verbose = args.includes("-v");
const filter = args.find((arg) => arg !== "-v") ?? "";
const selected = cases.filter((testCase) => testCase.id.includes(filter));
if (selected.length === 0) throw new Error(`"${filter}" ile eşleşen soru yok.`);

// Cases run in parallel, so collect the pipeline's logs per case and show them only for failures.
const print = console.log.bind(console);
const caseLogs = new AsyncLocalStorage<string[]>();
console.log = (...parts: unknown[]) => void caseLogs.getStore()?.push(parts.join(" "));

const rag = createRag(apiKey);

async function runCase(testCase: EvalCase): Promise<Result> {
  const logs: string[] = [];
  const start = performance.now();
  const finish = (status: Result["status"], details: string[]): Result => ({
    id: testCase.id,
    status,
    seconds: (performance.now() - start) / 1000,
    usedFallback: logs.some((line) => line.includes("sıradakine geçiliyor")),
    details: status === "pass" && !verbose ? [] : [...details, ...logs.map((line) => `  ${line}`)],
  });

  return caseLogs.run(logs, async () => {
    try {
      // The same path as the mobile app (/ask/stream)
      const { answer: stream, sources } = await rag.askStream(testCase.question, testCase.history);
      let answer = "";
      for await (const chunk of stream) answer += chunk;

      const problems = checkAnswer(testCase, {
        answer,
        retrieved: sources.map((doc) => doc.id),
        cited: citedSources(answer, sources).map((doc) => doc.id),
      });
      return finish(problems.length === 0 ? "pass" : "fail", [...problems, `cevap: ${answer.trim()}`]);
    } catch (err) {
      return finish("error", [err instanceof Error ? err.message : String(err)]);
    }
  });
}

const ICONS = { pass: "✅", fail: "❌", error: "⚠️ " };
const results: Result[] = [];
const queue = [...selected];
let nextStart = 0;
async function waitForTurn() {
  const wait = nextStart - performance.now();
  nextStart = Math.max(nextStart, performance.now()) + START_INTERVAL_MS;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await waitForTurn();
      const result = await runCase(next);
      results.push(result);
      print(`${ICONS[result.status]} ${result.id} (${result.seconds.toFixed(1)} sn)${result.usedFallback ? " [yedek model denendi]" : ""}`);
      for (const line of result.details) print(`     ${line}`);
    }
  })
);

const count = (status: Result["status"]) => results.filter((result) => result.status === status).length;
print(`\n${count("pass")}/${results.length} doğru, ${count("fail")} yanlış, ${count("error")} cevap alınamadı`);
process.exitCode = count("pass") === results.length ? 0 : 1;
