import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chunkMarkdown } from "../src/domain/llm/chunking.js";
import {
  decodeVector,
  embeddingText,
  encodeVector,
  hashText,
  loadKnowledge,
  readChunks,
  type KnowledgeIndex,
} from "../src/domain/llm/knowledgeBase.js";

describe("chunkMarkdown", () => {
  const file = (body: string) => `# Genel Şartlar\n\nKaynak: x\n\n${body}`;

  it("makes one chunk per article, without the notes about the source", () => {
    const chunks = chunkMarkdown("kasko", file("## A.1 Konu\n\nBir.\n\n## B.3.1 Bildirim\n\nİki.\n\nÜç.\n"));
    assert.deepEqual(chunks, [
      { id: "kasko-a-1", articleId: "kasko-a-1", title: "Genel Şartlar A.1 Konu", content: "Bir." },
      { id: "kasko-b-3-1", articleId: "kasko-b-3-1", title: "Genel Şartlar B.3.1 Bildirim", content: "İki.\nÜç." },
    ]);
  });

  it("splits a long article between paragraphs and repeats the list's introduction", () => {
    const intro = "Teminat dışındadır:";
    const body = `## A.5 Hariç\n\n${intro}\n\na) ${"x".repeat(30)}\n\nb) ${"y".repeat(30)}\n`;
    const chunks = chunkMarkdown("k", file(body), 60);
    assert.deepEqual(chunks.map((chunk) => chunk.id), ["k-a-5-1", "k-a-5-2"]);
    assert.deepEqual(chunks.map((chunk) => chunk.articleId), ["k-a-5", "k-a-5"]);
    assert.ok(chunks.every((chunk) => chunk.content.startsWith(intro)));
  });

  it("fails when the title is missing", () => {
    assert.throws(() => chunkMarkdown("k", "## A.1 Konu\n\nBir."), /Başlık/);
  });
});

describe("knowledge files", () => {
  // Fails when a text or the chunking changed without running `npm run ingest`.
  it("have up-to-date embeddings", () => {
    const documents = loadKnowledge("gemini-embedding-001");
    assert.ok(documents.length > 50);
    assert.equal(new Set(documents.map((doc) => doc.id)).size, documents.length);
    assert.ok(documents.every((doc) => doc.vector.length === documents[0]?.vector.length));
  });

  it("have ids the mobile app recognizes as citations", () => {
    for (const { id } of readChunks()) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)+$/);
  });
});

describe("loadKnowledge", () => {
  const chunk = { id: "k-1", articleId: "k-1", title: "T", content: "C" };
  const index: KnowledgeIndex = {
    model: "m",
    chunks: { "k-1": { hash: hashText(embeddingText(chunk)), vector: encodeVector([1, 0.5]) } },
  };

  it("joins each chunk with its vector", () => {
    assert.deepEqual(loadKnowledge("m", [chunk], index), [{ ...chunk, vector: [1, 0.5] }]);
  });

  it("rejects vectors from another model, a changed text and a missing chunk", () => {
    assert.throws(() => loadKnowledge("other", [chunk], index), /ingest/);
    assert.throws(() => loadKnowledge("m", [{ ...chunk, content: "D" }], index), /ingest/);
    assert.throws(() => loadKnowledge("m", [{ ...chunk, id: "k-2" }], index), /ingest/);
  });

  it("round-trips vectors at float32 precision", () => {
    assert.deepEqual(decodeVector(encodeVector([0.25, -2])), [0.25, -2]);
  });
});
