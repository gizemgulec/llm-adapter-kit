import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TaskRouter } from "../src/domain/llm/TaskRouter.js";
import { RagPipeline } from "../src/domain/llm/RagPipeline.js";
import type { Retriever, RetrievedDocument } from "../src/domain/llm/Retriever.js";
import { collect, scriptedProvider, silenceLogs } from "./helpers.js";

silenceLogs();

function setup() {
  const cheap = scriptedProvider("cheap", [{ text: "cheap", model: "c" }]);
  const reasoning = scriptedProvider("reasoning", [{ text: "reasoning", model: "r" }]);
  return { cheap, reasoning, router: new TaskRouter({ cheap, reasoning }) };
}

const messages = [{ role: "user" as const, content: "soru" }];

describe("TaskRouter", () => {
  for (const task of ["cheap", "reasoning"] as const) {
    it(`sends a ${task} task only to the ${task} provider`, async () => {
      const { router, cheap, reasoning } = setup();
      assert.equal((await router.complete({ messages, task })).text, task);
      assert.deepEqual(await collect(router.stream({ messages, task })), [task]);
      assert.equal(cheap.inputs.length, task === "cheap" ? 2 : 0);
      assert.equal(reasoning.inputs.length, task === "reasoning" ? 2 : 0);
    });
  }

  it("uses the reasoning provider when no task is given", async () => {
    const { router } = setup();
    assert.equal((await router.complete({ messages })).text, "reasoning");
  });
});

describe("RagPipeline model choice", () => {
  const doc = (id: string): RetrievedDocument => ({ id, title: id, content: "x", score: 0.8 });

  for (const [count, expected] of [[0, "cheap"], [1, "cheap"], [2, "reasoning"]] as const) {
    it(`uses the ${expected} model when ${count} documents are found`, async () => {
      const { router } = setup();
      const docs = [doc("a-1"), doc("b-2")].slice(0, count);
      const rag = new RagPipeline(router, { retrieve: async () => docs } as unknown as Retriever);
      assert.equal((await rag.ask("soru")).answer, expected);
      assert.deepEqual(await collect((await rag.askStream("soru")).answer), [expected]);
    });
  }
});
