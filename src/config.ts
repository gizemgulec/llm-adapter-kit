import "dotenv/config";

// The server, the evals and the ingest script can't do anything without the key.
export function requireApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) return apiKey;
  console.error("❌ GEMINI_API_KEY bulunamadı. .env.example dosyasını .env olarak kopyalayıp anahtarını yaz (barındırma hizmetinde ortam değişkeni olarak ekle).");
  process.exit(1);
}
