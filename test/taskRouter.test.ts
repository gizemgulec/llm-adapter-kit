import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TaskRouter } from "../src/infrastructure/taskRouter.js";
import { RagPipeline } from "../src/application/ragPipeline.js";
import type { Retriever } from "../src/application/retriever.js";
import type { RetrievedDocument } from "../src/domain/documents.js";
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
  const doc: RetrievedDocument = { id: "a-1", title: "A", content: "x", score: 0.8 };
  const ragFinding = (docs: RetrievedDocument[], router: TaskRouter) =>
    new RagPipeline(router, { retrieve: async () => docs } as unknown as Retriever);

  for (const [question, expected] of [
    ["Deprem hasarı kaskoya dahil mi?", "cheap"],
    ["Tam kasko ile dar kasko arasındaki fark nedir?", "reasoning"],
    ["Süre kasko ile trafik sigortasında aynı mı?", "reasoning"],
    ["Muafiyet öder miyim? Başvuru süresi ne?", "reasoning"],
    [`Kaza yaptım. ${"Uzun bir durum. ".repeat(8)}`, "reasoning"],
  ] as const) {
    it(`uses the ${expected} model for "${question.slice(0, 45)}"`, async () => {
      const { router, cheap, reasoning } = setup();
      const rag = ragFinding([doc], router);
      await rag.ask(question);
      await collect((await rag.askStream(question)).answer);
      assert.equal(cheap.inputs.length, expected === "cheap" ? 2 : 0);
      assert.equal(reasoning.inputs.length, expected === "reasoning" ? 2 : 0);
    });
  }
});
