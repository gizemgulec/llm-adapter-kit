// scripts/ingest.ts — embeds the texts in knowledge/ and stores the vectors in knowledge/index.json.
// Run `npm run ingest` after changing a text or the chunking, and commit the result.
// Only new or changed chunks are embedded.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { requireApiKey } from "../src/config.js";
import { GeminiEmbeddingAdapter } from "../src/infrastructure/gemini/geminiEmbeddingAdapter.js";
import {
  INDEX_URL,
  embeddingText,
  encodeVector,
  hashText,
  readChunks,
  type KnowledgeIndex,
} from "../src/infrastructure/knowledgeBase.js";
import { withRetry } from "../src/infrastructure/resilience/retry.js";
import { withTimeout } from "../src/infrastructure/resilience/timeout.js";

const CONCURRENCY = 5;

const embedder = new GeminiEmbeddingAdapter(requireApiKey());

const previous: KnowledgeIndex | null = existsSync(INDEX_URL)
  ? (JSON.parse(readFileSync(INDEX_URL, "utf8")) as KnowledgeIndex)
  : null;
const reusable = previous?.model === embedder.name ? previous.chunks : {};

const chunks = readChunks();
const results: KnowledgeIndex["chunks"] = {};
const queue = chunks.filter((chunk) => {
  const stored = reusable[chunk.id];
  if (stored?.hash !== hashText(embeddingText(chunk))) return true;
  results[chunk.id] = stored;
  return false;
});
console.log(`${chunks.length} parça, ${queue.length} tanesi embed edilecek.`);

// Writes what is done so far, so a run stopped by a rate limit can continue where it left off.
function save() {
  const ordered = Object.fromEntries(
    chunks.flatMap(({ id }) => (results[id] ? [[id, results[id]] as const] : []))
  );
  const index: KnowledgeIndex = { model: embedder.name, chunks: ordered };
  writeFileSync(INDEX_URL, JSON.stringify(index, null, 1) + "\n");
}

try {
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let chunk = queue.shift(); chunk; chunk = queue.shift()) {
        const text = embeddingText(chunk);
        // Waits up to ~30s in total, which covers the per-minute rate limit in most cases.
        const vector = await withRetry(() => withTimeout(20_000, (signal) => embedder.embed(text, "document", signal)), 5, 2000);
        results[chunk.id] = { hash: hashText(text), vector: encodeVector(vector) };
      }
    })
  );
} finally {
  save();
}
console.log(`Kaydedildi: ${Object.keys(results).length}/${chunks.length} parça.`);
