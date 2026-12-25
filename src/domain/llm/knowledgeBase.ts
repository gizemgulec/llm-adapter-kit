// src/domain/llm/knowledgeBase.ts
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { chunkMarkdown, type KnowledgeChunk } from "./chunking.js";

// The knowledge base: official general terms, stored as Markdown in knowledge/ (each file names its source).
// The embeddings are computed ahead of time by `npm run ingest` and stored in knowledge/index.json,
// so starting the server costs no embedding calls.
const KNOWLEDGE_FILES = ["kasko", "trafik"];
const KNOWLEDGE_DIR = new URL("../../../knowledge/", import.meta.url);
export const INDEX_URL = new URL("index.json", KNOWLEDGE_DIR);

export interface KnowledgeIndex {
  model: string;
  // By chunk id. `hash` identifies the embedded text; `vector` is base64 of little-endian float32 values.
  chunks: Record<string, { hash: string; vector: string }>;
}

export type EmbeddedChunk = KnowledgeChunk & { vector: number[] };

export function readChunks(): KnowledgeChunk[] {
  return KNOWLEDGE_FILES.flatMap((name) =>
    chunkMarkdown(name, readFileSync(new URL(`${name}.md`, KNOWLEDGE_DIR), "utf8"))
  );
}

// The title is embedded too: many articles don't say which insurance they belong to.
export const embeddingText = (chunk: KnowledgeChunk) => `${chunk.title}\n${chunk.content}`;
export const hashText = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

export const encodeVector = (vector: number[]) => Buffer.from(new Float32Array(vector).buffer).toString("base64");
export function decodeVector(encoded: string): number[] {
  const bytes = Uint8Array.from(Buffer.from(encoded, "base64"));
  return Array.from(new Float32Array(bytes.buffer));
}

// Joins the texts with their stored embeddings. Fails if they don't belong together:
// an outdated index would silently return wrong documents.
export function loadKnowledge(
  model: string,
  chunks: KnowledgeChunk[] = readChunks(),
  index: KnowledgeIndex = JSON.parse(readFileSync(INDEX_URL, "utf8")) as KnowledgeIndex
): EmbeddedChunk[] {
  if (index.model !== model) {
    throw new Error(`Embedding dizini "${index.model}" ile üretilmiş, "${model}" bekleniyordu. "npm run ingest" çalıştırın.`);
  }
  return chunks.map((chunk) => {
    const stored = index.chunks[chunk.id];
    if (stored?.hash !== hashText(embeddingText(chunk))) {
      throw new Error(`"${chunk.id}" için embedding güncel değil. "npm run ingest" çalıştırın.`);
    }
    return { ...chunk, vector: decodeVector(stored.vector) };
  });
}
