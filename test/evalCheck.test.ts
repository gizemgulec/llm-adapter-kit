import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkAnswer, type EvalAnswer } from "../eval/check.js";
import { cases, type EvalCase } from "../eval/cases.js";
import { knowledgeBase } from "../src/domain/llm/knowledgeBase.js";

const expected: EvalCase = {
  id: "x",
  question: "?",
  retrieves: ["a-1"],
  cites: ["a-1"],
  matches: [/evet/i],
  rejects: [/bilgim yok/i],
};
const good = { answer: "Evet [a-1].", retrieved: ["a-1", "b-2"], cited: ["a-1"] };

describe("eval checkAnswer", () => {
  it("accepts a correct answer, even if an extra document was retrieved", () => {
    assert.deepEqual(checkAnswer(expected, good), []);
  });

  const wrong: [string, Partial<EvalAnswer>, RegExp][] = [
    ["a document that wasn't retrieved", { retrieved: [] }, /belge bulunamadı: a-1/],
    ["a missing citation", { cited: [] }, /kaynak/],
    ["an unexpected citation", { cited: ["a-1", "b-2"] }, /kaynak/],
    ["a missing fact", { answer: "Belki" }, /cevapta yok/],
    ["a rejected phrase", { answer: "Evet ama bilgim yok" }, /cevapta olmamalı/],
  ];
  for (const [label, change, problem] of wrong) {
    it(`reports ${label}`, () => {
      const problems = checkAnswer(expected, { ...good, ...change });
      assert.equal(problems.length, 1);
      assert.match(problems[0] ?? "", problem);
    });
  }
});

describe("eval cases", () => {
  it("have unique ids and name only documents that exist", () => {
    assert.equal(new Set(cases.map((testCase) => testCase.id)).size, cases.length);
    const known = new Set(knowledgeBase.map((doc) => doc.id));
    for (const testCase of cases) {
      for (const id of [...testCase.retrieves, ...testCase.cites]) assert.ok(known.has(id), `${testCase.id}: ${id}`);
    }
  });
});
