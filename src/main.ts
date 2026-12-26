// src/main.ts
import "dotenv/config";
import { ModelStrategy } from "./domain/llm/modelStrategy.js";
import { TaskRouter } from "./domain/llm/taskRouter.js";
import { RagPipeline } from "./domain/llm/ragPipeline.js";
import { Retriever } from "./domain/llm/retriever.js";
import { loadKnowledge } from "./domain/llm/knowledgeBase.js";
import { GeminiEmbeddingAdapter } from "./domain/llm/adapters/geminiEmbeddingAdapter.js";

async function run() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error(".env dosyasında GEMINI_API_KEY bulunamadı.");

  const strategy = new ModelStrategy(apiKey);
  const provider = new TaskRouter({
    cheap: strategy.select("cheap"),
    reasoning: strategy.select("reasoning"),
  });
  const embedder = new GeminiEmbeddingAdapter(apiKey);
  const rag = new RagPipeline(provider, new Retriever(embedder, loadKnowledge(embedder.name)));

  const questions = [
    "Kasko hasarını kaç gün içinde bildirmeliyim?",
    "Değer kaybı trafik sigortasından alınır mı?",
    "Kaza bildirimi süresi kasko ile trafik sigortasında aynı mı?", // needs both texts
    "Evcil hayvan sigortası yapıyor musunuz?", // not in the texts
  ];

  for (const q of questions) {
    console.log("\n=== SORU ===");
    console.log(q);
    const result = await rag.ask(q);
    console.log("[Cevap]:", result.answer);
    console.log("[Kaynaklar]:", result.sources.map((source) => source.id));
  }
}

run();