import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ComplaintPipeline } from "../examples/complaintPipeline.js";
import { MultiTurnAgent } from "../examples/multiTurnAgent.js";
import { RequestRouter } from "../examples/requestRouter.js";
import { insuranceTools, runTool } from "../examples/tools.js";
import { scriptedProvider, silenceLogs } from "./helpers.js";

silenceLogs();

const answers = (...texts: string[]) => scriptedProvider("llm", texts.map((text) => ({ text, model: "m" })));

describe("ComplaintPipeline (chaining)", () => {
  it("gives the summary of the first step to the second", async () => {
    const provider = answers(" Dosya bekliyor. ", "YÜKSEK\n");
    assert.deepEqual(await new ComplaintPipeline(provider).run("Uzun şikayet"), { summary: "Dosya bekliyor.", urgency: "YÜKSEK" });
    assert.deepEqual(provider.inputs.map((input) => input.messages), [
      [{ role: "user", content: "Uzun şikayet" }],
      [{ role: "user", content: "Dosya bekliyor." }],
    ]);
  });
});

describe("RequestRouter (routing)", () => {
  for (const label of ["SIKAYET", "Şikâyet.", "SORU"]) {
    const complaint = label !== "SORU";
    it(`sends "${label}" to the ${complaint ? "complaint pipeline" : "question flow"}`, async () => {
      const provider = answers(label, "Özet metni", "ORTA");
      const { type, output } = await new RequestRouter(provider).route("Mesaj");
      assert.equal(type, complaint ? "complaint" : "question");
      assert.equal(output, complaint ? "Özet: Özet metni\nAciliyet: ORTA" : "Özet metni");
      assert.equal(provider.inputs.length, complaint ? 3 : 2);
    });
  }
});

describe("MultiTurnAgent", () => {
  it("uses one tool after another before it answers", async () => {
    const call = (name: string) => ({ text: "", model: "m", toolCalls: [{ name, args: { policyNumber: "12345" } }] });
    const provider = scriptedProvider("llm", [call("getPolicyInfo"), call("getContactInfo"), { text: "Bitti.", model: "m" }]);
    assert.equal(await new MultiTurnAgent(provider).run("12345?"), "Bitti.");
    const results = provider.inputs.at(-1)?.messages.flatMap((message) => (message.role === "tool" ? [message.content] : []));
    assert.deepEqual(results, ["Kasko poliçesi, bitiş tarihi: 15 Mart 2027", "Örnek Müşteri 1 - 0500 000 00 01"]);
  });

  it("has a handler for every declared tool, and returns errors as text for the model", () => {
    for (const { name } of insuranceTools) assert.doesNotMatch(runTool(name, { policyNumber: "12345" }), /Bilinmeyen araç/);
    assert.match(runTool("deleteEverything", {}), /Bilinmeyen araç/);
    assert.match(runTool("getPolicyInfo", { policyNumber: 12345 }), /policyNumber \(string\) gerekli/);
    assert.match(runTool("getPolicyInfo", { policyNumber: "99999" }), /bulunamadı/);
  });
});
