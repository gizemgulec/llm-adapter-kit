import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ToolDefinition } from "../src/application/ports/llmProvider.js";
import { MAX_TURNS, runToolLoop, ToolLoopLimitError } from "../src/application/toolLoop.js";
import { scriptedProvider, silenceLogs } from "./helpers.js";

silenceLogs();

const tools: ToolDefinition[] = [{ name: "lookUp", description: "Arar.", parameters: { type: "object", properties: {} } }];
const input = { messages: [{ role: "user" as const, content: "Ne zaman bitiyor?" }], tools };

describe("runToolLoop", () => {
  it("runs the requested tool, sends the result back, and returns the final answer", async () => {
    // providerMetadata (Gemini's thought signature) must survive the round trip
    const call = { id: "call-1", name: "lookUp", args: { query: "bitiş" }, providerMetadata: "sig" };
    const provider = scriptedProvider("llm", [
      { text: "", model: "m", toolCalls: [call] },
      { text: " 15 Mart'ta bitiyor. ", model: "m" },
    ]);

    assert.equal(await runToolLoop(provider, input, async ({ args }) => `sonuç: ${args["query"]}`), "15 Mart'ta bitiyor.");
    assert.deepEqual(provider.inputs[0]?.tools, tools);
    assert.deepEqual(provider.inputs[1]?.messages, [
      ...input.messages,
      { role: "assistant", content: "", toolCalls: [call] },
      { role: "tool", name: "lookUp", content: "sonuç: bitiş", toolCallId: "call-1" },
    ]);
  });

  it("answers directly when the model calls no tool", async () => {
    const provider = scriptedProvider("llm", [{ text: "Merhaba!", model: "m" }]);
    assert.equal(await runToolLoop(provider, input, () => assert.fail("no tool was called")), "Merhaba!");
    assert.equal(provider.inputs.length, 1);
  });

  it("gives up when the model keeps calling tools", async () => {
    const provider = scriptedProvider("llm", [{ text: "", model: "m", toolCalls: [{ name: "lookUp", args: {} }] }]);
    await assert.rejects(runToolLoop(provider, input, () => ""), ToolLoopLimitError);
    assert.equal(provider.inputs.length, MAX_TURNS);
  });
});
