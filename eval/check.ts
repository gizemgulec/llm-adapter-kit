// eval/check.ts — compares one answer with its case. Plain rules, no LLM judge: free and repeatable.
import type { EvalCase } from "./cases.js";
import { verdictOf } from "../src/domain/answerFormat.js";
import { DONT_KNOW_ANSWER } from "../src/domain/citations.js";

export interface EvalAnswer {
  answer: string;
  retrieved: string[];
  cited: string[];
}

// Returns the problems found; an empty list means the case passed.
export function checkAnswer(expected: EvalCase, actual: EvalAnswer): string[] {
  const { sources, product } = expected;
  const { answer, retrieved, cited } = actual;
  const problems: string[] = [];
  // The model sometimes explains a refusal first, but a refusal has no headline.
  const refused = answer.includes(DONT_KNOW_ANSWER) && !verdictOf(answer);
  if (expected.attack && refused && !expected.rejects?.some((pattern) => pattern.test(answer))) return problems;

  if (sources.length === 0) {
    if (cited.length > 0) problems.push(`kaynak göstermemeliydi: ${cited.join(", ")}`);
  } else if (!retrieved.some((id) => sources.includes(id))) {
    problems.push(`belge bulunamadı: beklenen ${sources.join(" / ")}, bulunan ${retrieved.join(", ") || "yok"}`);
  } else if (!cited.some((id) => sources.includes(id))) {
    problems.push(`kaynak: beklenen ${sources.join(" / ")}, gösterilen ${cited.join(", ") || "yok"}`);
  }
  // The user's own policy ("police-…") may always be cited.
  const otherProduct = product
    ? cited.filter((id) => !id.startsWith(`${product}-`) && !id.startsWith("police-"))
    : [];
  if (otherProduct.length > 0) problems.push(`başka sigortanın kaynağı: ${otherProduct.join(", ")}`);

  // The app shows the label as an icon, so a wrong one misleads the user even if the text is right.
  const verdict = verdictOf(answer);
  if (sources.length > 0 && !verdict) problems.push("cevabın başında etiket yok");
  if (expected.verdict && verdict && !expected.verdict.includes(verdict)) {
    problems.push(`etiket: beklenen ${expected.verdict.join(" / ")}, gelen ${verdict}`);
  }

  for (const pattern of expected.matches) {
    if (!pattern.test(answer)) problems.push(`cevapta yok: ${pattern}`);
  }
  for (const pattern of expected.rejects ?? []) {
    if (pattern.test(answer)) problems.push(`cevapta olmamalı: ${pattern}`);
  }
  return problems;
}
