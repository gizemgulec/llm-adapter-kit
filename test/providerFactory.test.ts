import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GeminiAdapter } from "../src/infrastructure/gemini/geminiAdapter.js";
import { ProviderFactory } from "../src/infrastructure/providerFactory.js";
import { collect } from "./helpers.js";

const factory = new ProviderFactory({ gemini: "test-key" });

describe("ProviderFactory", () => {
  it("creates a Gemini provider for the given model", () => {
    const provider = factory.create({ provider: "gemini", model: "gemini-test" });
    assert.ok(provider instanceof GeminiAdapter);
    assert.equal(provider.name, "gemini-test");
  });

  it("passes the thinking level to Gemini and shows it in the name", () => {
    const input = { messages: [{ role: "user" as const, content: "Selam" }] };
    const careful = factory.create({ provider: "gemini", model: "gemini-test", thinking: "medium" }) as GeminiAdapter;
    assert.equal(careful.name, "gemini-test (medium)");
    assert.deepEqual(careful.buildRequest(input).config?.thinkingConfig, { thinkingLevel: "MEDIUM" });

    const plain = factory.create({ provider: "gemini", model: "gemini-test" }) as GeminiAdapter;
    assert.equal(plain.buildRequest(input).config?.thinkingConfig, undefined); // the model's own default
  });

  it("creates a mock that answers without a network call, whole or as a stream", async () => {
    const provider = factory.create({ provider: "mock" });
    const input = { messages: [{ role: "user" as const, content: "Selam" }] };
    const { text } = await provider.complete(input);
    assert.match(text, /Selam/);
    assert.equal((await collect(provider.stream(input))).join(""), text);
  });
});
