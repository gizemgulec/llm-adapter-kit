// eval/check.ts — compares one answer with its case. Plain rules, no LLM judge: free and repeatable.
import type { EvalCase } from "./cases.js";

export interface EvalAnswer {
  answer: string;
  retrieved: string[];
  cited: string[];
}

// Returns the problems found; an empty list means the case passed.
export function checkAnswer(expected: EvalCase, actual: EvalAnswer): string[] {
  const problems: string[] = [];

  const notFound = expected.retrieves.filter((id) => !actual.retrieved.includes(id));
  if (notFound.length > 0) {
    problems.push(`belge bulunamadı: ${notFound.join(", ")}`);
  }
  if ([...expected.cites].sort().join() !== [...actual.cited].sort().join()) {
    problems.push(`kaynak: beklenen [${expected.cites.join(", ")}], gelen [${actual.cited.join(", ")}]`);
  }
  for (const pattern of expected.matches) {
    if (!pattern.test(actual.answer)) problems.push(`cevapta yok: ${pattern}`);
  }
  for (const pattern of expected.rejects ?? []) {
    if (pattern.test(actual.answer)) problems.push(`cevapta olmamalı: ${pattern}`);
  }
  return problems;
}
