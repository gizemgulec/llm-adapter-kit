import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JsonPolicyStore, parsePolicies } from "../src/domain/llm/adapters/jsonPolicyStore.js";
import { loadKnowledge } from "../src/domain/llm/knowledgeBase.js";

const valid = { id: "police-a", title: "A", lines: ["Sigorta: Kasko"] };

describe("JsonPolicyStore", () => {
  it("lists the sample policies and finds them by id", async () => {
    const store = new JsonPolicyStore();
    const policies = await store.list();
    assert.deepEqual(policies.map((policy) => policy.id), ["police-ornek-kasko", "police-ornek-trafik"]);
    assert.deepEqual(await store.get("police-ornek-trafik"), policies[1]);
    assert.equal(await store.get("yok"), undefined);
  });

  it("has no sample policy with the id of an article", async () => {
    const articleIds = new Set(loadKnowledge("gemini-embedding-001").map((doc) => doc.id));
    for (const { id } of await new JsonPolicyStore().list()) assert.ok(!articleIds.has(id));
  });
});

describe("parsePolicies", () => {
  it("accepts valid policies", () => assert.deepEqual(parsePolicies([valid]), [valid]));

  for (const [label, value, message] of [
    ["something other than a list", {}, /dizi olmalı/],
    ["an id the app wouldn't recognize as a citation", [{ ...valid, id: "Poliçe1" }], /1\. poliçenin id'si/],
    ["a repeated id", [valid, valid], /iki kez/],
    ["a missing title", [{ id: "police-a", lines: [] }], /title/],
    ["lines that aren't text", [{ ...valid, lines: [5] }], /lines/],
    ["an empty entry", [null], /1\. poliçenin id'si/],
  ] as const) {
    it(`rejects ${label}`, () => assert.throws(() => parsePolicies(value), message));
  }
});
