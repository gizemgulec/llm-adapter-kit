// Starts the server.
import { createServices } from "./composition.js";
import { requireApiKey } from "./config.js";
import { createApp } from "./http/app.js";

const services = createServices(requireApiKey());

// Comma-separated, e.g. ALLOWED_ORIGINS=https://a.example,https://b.example
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// CLIENT_IP_HEADER: only behind a hosting provider's proxy, e.g. x-real-ip on Railway (see QuestionLimitOptions).
const PORT = Number(process.env.PORT) || 3000;
createApp(services, { allowedOrigins, clientIpHeader: process.env.CLIENT_IP_HEADER }).listen(PORT, () => {
  console.log(`✅ Backend proxy çalışıyor: http://localhost:${PORT}`);
});
