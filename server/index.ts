// server/index.ts
// Wires the real providers into the app and starts the server. Routes live in app.ts.
import "dotenv/config";
import { createApp } from "./app.js";
import { RagPipeline } from "../src/domain/llm/RagPipeline.js";
import { FallbackProvider } from "../src/domain/llm/FallbackProvider.js";
import { Retriever } from "../src/domain/llm/knowledgeBase.js";
import { ModelStrategy } from "../src/domain/llm/ModelStrategy.js";
import { TaskRouter } from "../src/domain/llm/TaskRouter.js";
import { GeminiEmbeddingAdapter } from "../src/domain/llm/adapters/GeminiEmbeddingAdapter.js";

// --- Initialize the API key and pipeline once ---
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  throw new Error(".env dosyasında GEMINI_API_KEY bulunamadı.");
}
// Each task type has its own model, and the other model is its fallback.
// Only real providers here. MockAdapter is for tests: as a fallback it would send its
// placeholder text to users as if it were a real answer. Add a second real provider to these lists.
const strategy = new ModelStrategy(apiKey);
const cheap = strategy.select("cheap");
const reasoning = strategy.select("reasoning");
const provider = new TaskRouter({
  cheap: new FallbackProvider([cheap, reasoning]),
  reasoning: new FallbackProvider([reasoning, cheap]),
});
const retriever = new Retriever(new GeminiEmbeddingAdapter(apiKey));
const rag = new RagPipeline(provider, retriever);

// --- Start the server ---
const PORT = Number(process.env.PORT) || 3000;
createApp(rag).listen(PORT, () => {
  console.log(`✅ Backend proxy çalışıyor: http://localhost:${PORT}`);
});
