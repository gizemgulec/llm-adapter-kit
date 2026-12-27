import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Retriever } from "../src/application/retriever.js";
import type { EmbeddedChunk } from "../src/domain/documents.js";
import { ProviderUnavailableError } from "../src/application/errors.js";
import type { EmbeddingProvider } from "../src/application/ports/embeddingProvider.js";
import { ResilientEmbeddingProvider } from "../src/infrastructure/resilience/resilientEmbeddingProvider.js";
import { httpError, silenceLogs } from "./helpers.js";

silenceLogs();

// Each document gets its own axis, so a question's similarity to it is easy to control.
const documents: EmbeddedChunk[] = [
  { id: "cam", articleId: "cam", title: "Cam", content: "c", vector: [1, 0, 0] },
  { id: "hasar", articleId: "hasar", title: "Hasar", content: "h", vector: [0, 1, 0] },
  { id: "trafik", articleId: "trafik", title: "Trafik", content: "t", vector: [0, 0, 1] },
];

function embedderReturning(vector: number[], errors: Error[] = []) {
  const calls: { text: string; purpose: string }[] = [];
  const embedder: EmbeddingProvider = {
    name: "fake",
    async embed(text, purpose) {
      calls.push({ text, purpose });
      const error = errors.shift();
      if (error) throw error;
      return vector;
    },
  };
  return { embedder, calls };
}

const ids = (docs: { id: string }[]) => docs.map((doc) => doc.id);

describe("Retriever", () => {
  it("returns the document the question is about, without its vector", async () => {
    const [doc, ...rest] = await new Retriever(embedderReturning([1, 0, 0]).embedder, documents).retrieve("q");
    assert.deepEqual(doc, { id: "cam", articleId: "cam", title: "Cam", content: "c", score: 1 });
    assert.deepEqual(rest, []);
  });

  it("leaves out documents below the minimum score", async () => {
    const retriever = new Retriever(embedderReturning([1, 1, 0]).embedder, documents); // similarity 0.707
    assert.deepEqual(await retriever.retrieve("q", { topN: 4, minScore: 0.75 }), []);
    assert.deepEqual(ids(await retriever.retrieve("q", { topN: 4, minScore: 0.7 })), ["cam", "hasar"]);
  });

  it("sorts by score and keeps the best topN", async () => {
    const docs = await new Retriever(embedderReturning([1, 3, 2]).embedder, documents).retrieve("q", { topN: 2, minScore: 0 });
    assert.deepEqual(ids(docs), ["hasar", "trafik"]);
  });

  it("searches only the documents whose id starts with idPrefix, before taking the best topN", async () => {
    const retriever = new Retriever(embedderReturning([1, 3, 2]).embedder, documents);
    assert.deepEqual(ids(await retriever.retrieve("q", { topN: 1, minScore: 0, idPrefix: "tra" })), ["trafik"]);
  });

  it("embeds only the question, as a question", async () => {
    const { embedder, calls } = embedderReturning([1, 0, 0]);
    await new Retriever(embedder, documents).retrieve("soru");
    assert.deepEqual(calls, [{ text: "soru", purpose: "question" }]);
  });
});

describe("ResilientEmbeddingProvider", () => {
  it("keeps the model's name, which identifies the vectors", () => {
    assert.equal(new ResilientEmbeddingProvider(embedderReturning([1]).embedder).name, "fake");
  });

  it("retries a transient error", async () => {
    const { embedder, calls } = embedderReturning([1, 0, 0], [httpError(503)]);
    assert.deepEqual(await new ResilientEmbeddingProvider(embedder).embed("q", "question"), [1, 0, 0]);
    assert.equal(calls.length, 2);
  });

  it("throws ProviderUnavailableError when embedding fails, and works again afterwards", async () => {
    const provider = new ResilientEmbeddingProvider(embedderReturning([1, 0, 0], [httpError(400)]).embedder);
    await assert.rejects(provider.embed("q", "question"), ProviderUnavailableError);
    assert.deepEqual(await provider.embed("q", "question"), [1, 0, 0]);
  });
});
