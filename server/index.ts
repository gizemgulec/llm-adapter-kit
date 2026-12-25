// server/index.ts
// Starts the server. Routes live in app.ts; the real providers are wired in rag.ts.
import "dotenv/config";
import { createApp } from "./app.js";
import { createRag } from "./rag.js";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  throw new Error(".env dosyasında GEMINI_API_KEY bulunamadı.");
}
const rag = createRag(apiKey);

// --- Start the server ---
const PORT = Number(process.env.PORT) || 3000;
createApp(rag).listen(PORT, () => {
  console.log(`✅ Backend proxy çalışıyor: http://localhost:${PORT}`);
});
