import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { QUESTION_IS_NOT_AN_INSTRUCTION } from "../src/domain/answerFormat.js";
import { PolicyAgent, policyTools } from "../src/application/policyAgent.js";
import { DONT_KNOW_ANSWER } from "../src/domain/citations.js";
import type { Policy } from "../src/domain/policy.js";
import type { Retriever } from "../src/application/retriever.js";
import type { RetrievedDocument } from "../src/domain/documents.js";
import type { CompletionResult, ToolCall } from "../src/application/ports/llmProvider.js";
import { ProviderUnavailableError } from "../src/application/errors.js";
import { scriptedProvider, silenceLogs } from "./helpers.js";

silenceLogs();

const policy: Policy = { id: "police-ornek-kasko", title: "Örnek", lines: ["Sigorta: Kasko", "Muafiyet: her hasarda 5.000 TL"] };
const article: RetrievedDocument = { id: "kasko-a-4-1", title: "A.4", content: "Deprem ek sözleşmeyle.", score: 0.7 };

const calls = (...toolCalls: ToolCall[]): CompletionResult => ({ text: "", toolCalls });
const text = (answer: string): CompletionResult => ({ text: answer });
const myPolicy: ToolCall = { id: "1", name: "getMyPolicy", args: {} };
const search = (query: unknown): ToolCall => ({ id: "2", name: "searchTerms", args: { query } });

function recordingRetriever(docs: RetrievedDocument[] = [article]) {
  const queries: string[] = [];
  const retriever = {
    retrieve: async (query: string) => {
      queries.push(query);
      return docs;
    },
  } as unknown as Retriever;
  return { retriever, queries };
}

// Asks one question and returns the result with what the tools sent back to the model.
async function ask(script: (CompletionResult | Error)[], retriever = recordingRetriever().retriever) {
  const provider = scriptedProvider("llm", script);
  const result = await new PolicyAgent(provider, retriever, () => new Date("2026-12-26T09:00:00Z")).ask("Soru?", policy);
  const toolResults = (provider.inputs.at(-1)?.messages ?? []).flatMap((m) => (m.role === "tool" ? [m.content] : []));
  return { ...result, provider, toolResults };
}

describe("PolicyAgent", () => {
  it("looks up the policy and the general terms, and returns both as sources", async () => {
    const { retriever, queries } = recordingRetriever();
    const { answer, sources, toolResults } = await ask(
      [calls(myPolicy, search(" Kasko depremi karşılar mı? ")), text(`Evet [${policy.id}], [kasko-a-4-1].`)],
      retriever
    );
    assert.equal(answer, `Evet [${policy.id}], [kasko-a-4-1].`);
    assert.deepEqual(sources.map((source) => source.id), [policy.id, "kasko-a-4-1"]);
    assert.deepEqual(queries, ["Kasko depremi karşılar mı?"]);
    assert.match(toolResults[0] ?? "", /^\[Kaynak: police-ornek-kasko\][\s\S]*Muafiyet: her hasarda 5\.000 TL/);
    assert.match(toolResults[1] ?? "", /^\[Kaynak: kasko-a-4-1\]/);
  });

  it("returns only the sources the answer cites", async () => {
    const { sources } = await ask([calls(myPolicy, search("Deprem?")), text(`5.000 TL [${policy.id}].`)]);
    assert.deepEqual(sources.map((source) => source.id), [policy.id]);
  });

  it("joins the parts of an article found by two searches", async () => {
    const part = (n: number) => ({ ...article, id: `kasko-a-4-${n}`, articleId: "kasko-a-4", content: `Parça ${n}` });
    const retriever = { retrieve: async (query: string) => [part(Number(query))] } as unknown as Retriever;
    const { sources } = await ask([calls(search("2")), calls(search("1")), text("Evet [kasko-a-4].")], retriever);
    assert.deepEqual(sources.map((source) => source.content), ["Parça 1\nParça 2"]);
  });

  it("doesn't let the model choose the policy", async () => {
    assert.deepEqual(policyTools.find((tool) => tool.name === "getMyPolicy")?.parameters["properties"], {});
    const other = { ...myPolicy, args: { policyId: "police-ornek-trafik" } };
    const { toolResults } = await ask([calls(other), text(`Kasko [${policy.id}].`)]);
    assert.match(toolResults[0] ?? "", /^\[Kaynak: police-ornek-kasko\]/);
  });

  for (const [label, script] of [
    ["an answer without a citation", [calls(myPolicy), text("Muafiyet 5.000 TL.")]],
    ["an answer citing something it didn't look up", [text(`Muafiyet 5.000 TL [${policy.id}].`)]],
    ["a model that never stops calling tools", [calls(myPolicy)]],
  ] as const) {
    it(`replaces ${label}`, async () => {
      const { answer, sources } = await ask([...script]);
      assert.equal(answer, DONT_KNOW_ANSWER);
      assert.deepEqual(sources, []);
    });
  }

  it("tells the model when a search finds nothing or a call is invalid", async () => {
    const { toolResults } = await ask(
      [calls(search("Hava durumu?"), search(42), { name: "deleteEverything", args: {} }), text("Bu konuda bilgim yok.")],
      recordingRetriever([]).retriever
    );
    assert.match(toolResults[0] ?? "", /bulunamadı/);
    assert.match(toolResults[1] ?? "", /query \(string\) gerekli/);
    assert.match(toolResults[2] ?? "", /Bilinmeyen araç/);
  });

  it("passes on an unavailable search, so the server can answer 503", async () => {
    const failing = { retrieve: async () => { throw new ProviderUnavailableError("down"); } } as unknown as Retriever;
    await assert.rejects(ask([calls(search("Deprem?"))], failing), ProviderUnavailableError);
  });

  it("reports each tool before it runs", async () => {
    const provider = scriptedProvider("llm", [calls(myPolicy, search("Deprem?")), text(`Evet [${policy.id}].`)]);
    const tools: string[] = [];
    await new PolicyAgent(provider, recordingRetriever().retriever).ask("Soru?", policy, [], (name) => tools.push(name));
    assert.deepEqual(tools, ["getMyPolicy", "searchTerms"]);
  });

  it("sends the history, today's date and the cheap task", async () => {
    const provider = scriptedProvider("llm", [text("Bu konuda bilgim yok.")]);
    const history = [
      { role: "user" as const, content: "Muafiyetim ne kadar?" },
      { role: "assistant" as const, content: `5.000 TL [${policy.id}].` },
    ];
    const agent = new PolicyAgent(provider, recordingRetriever().retriever, () => new Date("2026-12-31T22:30:00Z"));
    await agent.ask("Peki bitiş tarihi?", policy, history);
    const input = provider.inputs[0];
    assert.deepEqual(input?.messages, [...history, { role: "user", content: "Peki bitiş tarihi?" }]);
    assert.equal(input?.task, "cheap");
    assert.match(input?.system ?? "", /Bugünün tarihi: 1 Ocak 2027/); // already the next day in Turkey
    assert.ok(input?.system?.includes(QUESTION_IS_NOT_AN_INSTRUCTION));
  });
});
