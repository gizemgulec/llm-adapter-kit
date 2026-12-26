// server/index.ts
// Starts the server. Routes live in routes.ts; the real providers are wired in rag.ts.
import "dotenv/config";
import { createApp } from "./routes.js";
import { createServices } from "./rag.js";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  throw new Error(".env dosyasında GEMINI_API_KEY bulunamadı.");
}
const services = createServices(apiKey);

// Comma-separated, e.g. ALLOWED_ORIGINS=http://localhost:8081,https://example.com
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// --- Start the server ---
const PORT = Number(process.env.PORT) || 3000;
createApp(services, { allowedOrigins }).listen(PORT, () => {
  console.log(`✅ Backend proxy çalışıyor: http://localhost:${PORT}`);
});
