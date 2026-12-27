// eval/runner.ts — asks the real pipeline one case and checks the answer. Shared by run.ts and compare.ts.
import { AsyncLocalStorage } from "node:async_hooks";
import { createServices, type ServiceOptions } from "../src/composition.js";
import { citedSources } from "../src/domain/citations.js";
import type { RetrievedDocument } from "../src/domain/documents.js";
import type { ModelCall } from "../src/infrastructure/measuredProvider.js";
import type { EvalCase } from "./cases.js";
import { checkAnswer } from "./check.js";

export type Result = {
  id: string;
  status: "pass" | "fail" | "error"; // error: no answer at all (e.g. Gemini unavailable), not a wrong one
  seconds: number;
  calls: ModelCall[]; // the requests to the models, including failed ones
  usedFallback: boolean; // the chosen model failed or timed out, so the other one answered
  details: string[];
};

// Cases run in parallel, so collect the pipeline's logs and measurements per case. Logs are shown only for failures.
export const print = console.log.bind(console);
const currentCase = new AsyncLocalStorage<{ logs: string[]; calls: ModelCall[] }>();
console.log = (...parts: unknown[]) => void currentCase.getStore()?.logs.push(parts.join(" "));

// Gemini's quota errors are over 1500 characters long; the start names the limit.
const MAX_ERROR_LENGTH = 500;

export const ICONS = { pass: "✅", fail: "❌", error: "⚠️ " };

export function createRunner(
  apiKey: string,
  { verbose, ...options }: { verbose: boolean } & Pick<ServiceOptions, "onlyModel">
): (testCase: EvalCase) => Promise<Result> {
  const { assistant, policies } = createServices(apiKey, {
    ...options,
    onModelCall: (call) => void currentCase.getStore()?.calls.push(call),
  });

  // The same path as the mobile app (/ask/stream).
  async function answerCase({ question, history, policyId }: EvalCase) {
    const policy = policyId ? await policies.get(policyId) : undefined;
    if (policyId && !policy) throw new Error(`Poliçe yok: ${policyId}`);
    const { answer: stream, sources } = await assistant.askStream({ question, history, policy });
    let answer = "";
    for await (const chunk of stream) answer += chunk;
    return { answer, sources };
  }

  return async function runCase(testCase: EvalCase): Promise<Result> {
    const logs: string[] = [];
    const calls: ModelCall[] = [];
    const start = performance.now();
    const finish = (status: Result["status"], details: string[]): Result => ({
      id: testCase.id,
      status,
      seconds: (performance.now() - start) / 1000,
      calls,
      usedFallback: logs.some((line) => line.includes("sıradakine geçiliyor")),
      details: status === "pass" && !verbose ? [] : [...details, ...logs.map((line) => `  ${line}`)],
    });

    return currentCase.run({ logs, calls }, async () => {
      try {
        const { answer, sources } = await answerCase(testCase);

        const problems = checkAnswer(testCase, {
          answer,
          retrieved: partIds(sources),
          cited: partIds(citedSources(answer, sources)),
        });
        return finish(problems.length === 0 ? "pass" : "fail", [...problems, `cevap: ${answer.trim()}`]);
      } catch (err) {
        return finish("error", [(err instanceof Error ? err.message : String(err)).slice(0, MAX_ERROR_LENGTH)]);
      }
    });
  };
}

export function formatScore(results: Result[]): string {
  const count = (status: Result["status"]) => results.filter((result) => result.status === status).length;
  return `${count("pass")}/${results.length} doğru, ${count("fail")} yanlış, ${count("error")} cevap alınamadı`;
}

// The cases name parts, not whole articles: the text shown to the user must contain the part with the answer.
const partIds = (docs: RetrievedDocument[]) => docs.flatMap((doc) => doc.parts ?? [doc.id]);

// Returns a function that waits until the next request may start, to stay below a limit per minute.
export function createPacer(): (interval: number) => Promise<void> {
  let nextStart = 0;
  return async (interval) => {
    const wait = nextStart - performance.now();
    nextStart = Math.max(nextStart, performance.now()) + interval;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  };
}
