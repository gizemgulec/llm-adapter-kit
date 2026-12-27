// Runs the pattern examples with the real model: npm run demo (needs the API key, makes 7 or more requests).
import { CHEAP_MODEL } from "../src/composition.js";
import { requireApiKey } from "../src/config.js";
import { ProviderFactory } from "../src/infrastructure/providerFactory.js";
import { FallbackProvider } from "../src/infrastructure/resilience/fallbackProvider.js";
import { MultiTurnAgent } from "./multiTurnAgent.js";
import { RequestRouter } from "./requestRouter.js";

const factory = new ProviderFactory({ gemini: requireApiKey() });
const provider = new FallbackProvider([factory.create(CHEAP_MODEL)]); // for its retries and time limit

console.log("\n=== Routing ve chaining ===");
const router = new RequestRouter(provider);
for (const message of [
  "Hasar dosyam üç haftadır bekliyor, kimse geri dönmüyor. Aracım hâlâ serviste!",
  "Kasko ile trafik sigortası arasındaki fark nedir?",
]) {
  const { type, output } = await router.route(message);
  console.log(`\nMesaj: ${message}\nTür: ${type}\n${output}`);
}

console.log("\n=== Multi-turn agent ===");
const goal = "12345 numaralı poliçe ne zaman bitiyor ve sahibine hangi numaradan ulaşırım?";
console.log(`\nHedef: ${goal}\nCevap: ${await new MultiTurnAgent(provider).run(goal)}`);
