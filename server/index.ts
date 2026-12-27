// server/index.ts
// Starts the server. Routes live in routes.ts; the real providers are wired in rag.ts.
import "dotenv/config";
import { createApp } from "./routes.js";
import { createServices } from "./rag.js";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("❌ GEMINI_API_KEY bulunamadı. .env.example dosyasını .env olarak kopyalayıp anahtarını yaz (barındırma hizmetinde ortam değişkeni olarak ekle).");
  process.exit(1);
}
const services = createServices(apiKey);

// Comma-separated, e.g. ALLOWED_ORIGINS=http://localhost:8081,https://example.com
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// --- Start the server ---
// CLIENT_IP_HEADER: only behind a hosting provider's proxy, e.g. x-real-ip on Railway (see AppOptions).
const PORT = Number(process.env.PORT) || 3000;
createApp(services, { allowedOrigins, clientIpHeader: process.env.CLIENT_IP_HEADER }).listen(PORT, () => {
  console.log(`✅ Backend proxy çalışıyor: http://localhost:${PORT}`);
});
