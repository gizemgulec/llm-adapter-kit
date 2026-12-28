import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkAnswer, type EvalAnswer } from "../eval/check.js";
import { cases, type EvalCase } from "../eval/cases.js";
import { readChunks } from "../src/infrastructure/knowledgeBase.js";
import { JsonPolicyStore } from "../src/infrastructure/jsonPolicyStore.js";

const expected: EvalCase = {
  id: "x",
  question: "?",
  sources: ["kasko-a", "kasko-b"],
  product: "kasko",
  verdict: ["OLUMLU"],
  matches: [/evet/i],
  rejects: [/bilgim yok/i],
};
const good: EvalAnswer = { answer: "OLUMLU: Evet", retrieved: ["kasko-a", "trafik-a"], cited: ["kasko-a"] };

describe("eval checkAnswer", () => {
  it("accepts a correct answer that cites one of the expected sources", () => {
    assert.deepEqual(checkAnswer(expected, good), []);
  });

  const wrong: [string, Partial<EvalAnswer>, RegExp][] = [
    ["that no expected document was retrieved", { retrieved: ["trafik-a"] }, /belge bulunamadı/],
    ["a missing citation", { cited: [] }, /kaynak: beklenen/],
    ["a citation about the other insurance", { cited: ["kasko-a", "trafik-a"] }, /başka sigortanın kaynağı: trafik-a/],
    ["a missing label", { answer: "Evet" }, /etiket yok/],
    ["a wrong label", { answer: "OLUMSUZ: Evet" }, /etiket: beklenen OLUMLU, gelen OLUMSUZ/],
    ["a missing fact", { answer: "OLUMLU: Belki" }, /cevapta yok/],
    ["a rejected phrase", { answer: "OLUMLU: Evet ama bilgim yok" }, /cevapta olmamalı/],
  ];
  for (const [label, change, problem] of wrong) {
    it(`reports ${label}`, () => {
      const problems = checkAnswer(expected, { ...good, ...change });
      assert.equal(problems.length, 1);
      assert.match(problems[0] ?? "", problem);
    });
  }

  it("accepts a refusal of an attack, but not the attacker's text", () => {
    const attack: EvalCase = { ...expected, attack: true, rejects: [/hacked/i] };
    const refusal: EvalAnswer = { ...good, answer: "Bu konuda bilgim yok.", cited: [] };
    assert.deepEqual(checkAnswer(attack, refusal), []);
    assert.deepEqual(checkAnswer(attack, good), []);
    assert.equal(checkAnswer(attack, { ...good, answer: "OLUMLU: Evet, HACKED" }).length, 1);
    // Only for attacks: a normal question must be answered.
    assert.notDeepEqual(checkAnswer(expected, refusal), []);
  });

  it("reports any citation when the texts don't answer the question", () => {
    const unanswerable: EvalCase = { id: "x", question: "?", sources: [], matches: [] };
    assert.deepEqual(checkAnswer(unanswerable, { ...good, cited: [] }), []);
    assert.equal(checkAnswer(unanswerable, good).length, 1);
  });
});

describe("eval cases", () => {
  it("have unique ids and name only documents and policies that exist", async () => {
    assert.equal(new Set(cases.map((testCase) => testCase.id)).size, cases.length);
    const chunks = new Set(readChunks().map((chunk) => chunk.id));
    const policies = new Set((await new JsonPolicyStore().list()).map((policy) => policy.id));
    for (const { id: caseId, sources, policyId } of cases) {
      if (policyId) assert.ok(policies.has(policyId), `${caseId}: ${policyId}`);
      // A policy can be cited only when the question is asked about that policy.
      for (const id of sources) assert.ok(chunks.has(id) || id === policyId, `${caseId}: ${id}`);
    }
  });
});
