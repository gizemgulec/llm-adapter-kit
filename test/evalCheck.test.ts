import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkAnswer, type EvalAnswer } from "../eval/check.js";
import { cases, type EvalCase } from "../eval/cases.js";
import { readChunks } from "../src/domain/llm/knowledgeBase.js";

const expected: EvalCase = {
  id: "x",
  question: "?",
  sources: ["kasko-a", "kasko-b"],
  product: "kasko",
  matches: [/evet/i],
  rejects: [/bilgim yok/i],
};
const good: EvalAnswer = { answer: "Evet.", retrieved: ["kasko-a", "trafik-a"], cited: ["kasko-a"] };

describe("eval checkAnswer", () => {
  it("accepts a correct answer that cites one of the expected sources", () => {
    assert.deepEqual(checkAnswer(expected, good), []);
  });

  const wrong: [string, Partial<EvalAnswer>, RegExp][] = [
    ["that no expected document was retrieved", { retrieved: ["trafik-a"] }, /belge bulunamadı/],
    ["a missing citation", { cited: [] }, /kaynak: beklenen/],
    ["a citation about the other insurance", { cited: ["kasko-a", "trafik-a"] }, /başka sigortanın kaynağı: trafik-a/],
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

  it("reports any citation when the texts don't answer the question", () => {
    const unanswerable: EvalCase = { id: "x", question: "?", sources: [], matches: [] };
    assert.deepEqual(checkAnswer(unanswerable, { ...good, cited: [] }), []);
    assert.equal(checkAnswer(unanswerable, good).length, 1);
  });
});

describe("eval cases", () => {
  it("have unique ids and name only documents that exist", () => {
    assert.equal(new Set(cases.map((testCase) => testCase.id)).size, cases.length);
    const known = new Set(readChunks().map((chunk) => chunk.id));
    for (const testCase of cases) {
      for (const id of testCase.sources) assert.ok(known.has(id), `${testCase.id}: ${id}`);
    }
  });
});
