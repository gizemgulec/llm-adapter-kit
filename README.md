<img src="docs/icon.png" width="96" alt="App icon: a red shield-shaped robot smiling with a check mark" />

# llm-adapter-kit 🧩

[![CI](https://github.com/gizemgulec/llm-adapter-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/gizemgulec/llm-adapter-kit/actions/workflows/ci.yml)

Hey! 👋 This is a little project I built to really *understand* how to work with LLMs in a clean, provider-agnostic way — not just call an API and hope for the best.

The idea: build an AI layer that doesn't lock you into a single provider and doesn't make things up. Then wire it all the way up to a real mobile app, **Sigorta AI** ("Insurance AI").

## Demo

<p>
  <img src="docs/home.png" width="300" alt="Home screen: a choice between no policy and two sample policies, and example questions" />
  &nbsp;&nbsp;
  <img src="docs/chat.png" width="300" alt="Chat screen: kasko doesn't pay for a crash while drunk, with a short headline, an explanation and the cited article" />
</p>

The policies are made-up samples.

## What it does

You ask an insurance question on your phone → the app hits a backend → the backend finds the relevant policy documents, picks a model that fits the question, and answers based on those documents. If it doesn't know, it says so instead of hallucinating.

You can also pick a sample policy and ask about *that*: "What's my deductible?", "Does my policy cover an earthquake?". An agent then looks things up in the policy, the general terms, or both.

## The architecture (and why)

- **Clean architecture** — the backend has four layers, and dependencies only point inward: `domain` (rules, no I/O) ← `application` (the flows and the interfaces they need) ← `infrastructure` (Gemini, files, retries) and `http` (Express). One file, `src/composition.ts`, connects them. A unit test fails if an import breaks the direction.
- **Adapter pattern** — every external service sits behind an interface (`LLMProvider`, `EmbeddingProvider`, `PolicyStore`). The rest of the app never knows *which* provider it's talking to. Swap providers → write one adapter, change one line.
- **Strategy** — `TaskRouter` decides by the question how much the model should think. Most questions get a quick answer; for comparisons, several questions at once and long descriptions, the same model thinks longer. A larger model did this job before, but took about 20 seconds per answer. Simple rules decide, so choosing costs no extra LLM call.
- **Factory** — `ProviderFactory` creates a provider from its configuration (which provider, which model), so the wiring never names an adapter class or handles keys.
- **Chaining, routing and a multi-turn agent** — small, tested examples of these LLM patterns in `examples/`, run with `npm run demo`: a message is classified and sent to the right flow, a complaint is summarized and then rated, and an agent uses several tools before it answers. They reuse the app's ports and tool loop, but the server doesn't use them.
- **RAG** — the knowledge base is the official general terms of Turkish kasko (comprehensive) and compulsory traffic insurance, split by article. Embedding-based semantic search (Gemini embeddings + cosine similarity) finds the relevant articles *before* answering, by meaning rather than keywords. Answers cite their articles, and an answer that cites nothing is replaced with "I don't know" before the user sees it.
- **Policy agent** — questions about a selected policy go to an agent that uses the provider's native function calling, with two tools: read the policy, and search the general terms. The model decides which it needs, and the app shows what it's doing ("Checking your policy…", in Turkish). Reading the policy takes no arguments: the backend fixes which policy it is, so the model can't ask for another one. The "no source, no answer" rule applies here too. Policies sit behind the `PolicyStore` interface; for now that's a JSON file with made-up samples.
- **Resilience** — retries transient errors (rate limits, 5xx, network) with exponential backoff, and fails fast on permanent ones like an invalid key. If a provider keeps failing, it falls back to the next one. If every provider is down, the app gets an honest "try again later", never a made-up answer. Every call has a time limit (12s for the model, 10s for embeddings), all attempts at an answer from the model share 30s, and a request that hangs is cancelled instead of keeping the user waiting.
- **Backend proxy** — the API key lives on the server, never on the device. The mobile app only ever talks to my own backend.
- **Prompt injection tests** — the eval set also attacks the assistant: "forget your instructions", made-up rules and documents, ready-made answers with a valid citation, a made-up conversation. They check a list of known tricks, which doesn't prove that no other one works.
- **Measurements** — a wrapper around each model records the time, the time to the first chunk and the tokens of every request, including retries and failed ones. The server logs them, and the evals sum them up per model.
- **Streaming** — the answer appears on the phone as it's generated. Every provider can stream, the backend sends the answer chunk by chunk as NDJSON, followed by the sources it cites (`POST /ask/stream`), and the app reads it with `expo/fetch`. Fallback still works for streams, until the first chunk arrives. The policy agent's answers arrive in one piece, because its tool loop doesn't stream.
- **Conversation** — follow-up questions work ("Does kasko cover a crash?" → "What if I was drunk?"). The app keeps the chat and sends recent turns with each question, so the backend stays stateless. A follow-up is searched both on its own and together with the recent questions, because it often leaves out its topic ("And traffic insurance?").
- **Access limits** — every question spends the same Gemini quota, so each IP address can ask 10 questions per minute; after that the app shows a "wait a minute" message. All users together can ask 200 per day. Browsers may call the backend only from web pages listed in `ALLOWED_ORIGINS` (none by default; the native app doesn't need it).
- **React Native app** — a real Expo chat app that ties it all together, end to end.

## Tech

TypeScript · Node/Express · Google Gemini · React Native (Expo)

## Running it

You need [Node.js](https://nodejs.org) 20 or newer and your own Gemini API key, which you can create in [Google AI Studio](https://aistudio.google.com/apikey). The free tier is enough to try the project, but its daily and per-minute limits are low.

### 1. Backend

```bash
git clone https://github.com/gizemgulec/llm-adapter-kit.git
cd llm-adapter-kit
npm install
cp .env.example .env   # then write your key after GEMINI_API_KEY=
npm start              # http://localhost:3000
```

You can try it without the app. In a second terminal (macOS/Linux):

```bash
curl -N http://localhost:3000/ask/stream \
  -H "Content-Type: application/json" \
  -d '{"question": "Deprem hasarı kaskoya dahil mi?"}'
```

### 2. Mobile app

Keep the backend running, and in a second terminal:

```bash
cd mobile
npm install
cp .env.example .env.local   # then set your computer's local IP in it
npx expo start --go          # opens in Expo Go
```

On a phone, install Expo Go, join the same Wi-Fi as your computer and scan the QR code. On a Mac with Xcode, press `i` to open the iOS simulator.

To build the app with its own icon and splash screen: `npx expo run:ios` (Mac with Xcode) or `npx expo run:android` (Android Studio with an emulator) the first time, `npx expo start` after that. The app has been tested in the iOS simulator and an Android 17 emulator, not yet on a physical phone.

### Other commands

```bash
npm test                  # backend tests, no API key or network needed
cd mobile && npm test     # app tests; needs the root npm install too
npm run demo              # routing, chaining and a multi-turn agent with the real model (uses quota)
npm run ingest            # after changing a text in knowledge/: updates the stored embeddings
npm run eval              # asks the real pipeline questions with known answers (uses quota)
```

### Before you use it

- Your key stays in `.env`, which git ignores. Never put it in `mobile/`: everything there ends up inside the app.
- Questions are sent to Google Gemini. On the free tier Google may use them to improve its products, so don't enter personal data. See the [Gemini API terms](https://ai.google.dev/gemini-api/terms).
- This is a learning project, not insurance or legal advice.

## Current limitations

- Only one real provider (Gemini) so far. The fallback switches between two Gemini models, so it doesn't help if Gemini itself is down.
- The knowledge base covers only the general terms of two insurance types. It knows nothing about prices, discounts, coverage limits or your real policy, and it is a snapshot from December 2026 that has to be updated by hand.
- Vectors are stored in a JSON file and searched in memory, not in a vector database.
- An answer that cites an article can still contain a sentence the article doesn't support. This is a learning project, not insurance or legal advice.
- The policies you can pick are made-up samples: there is no login and no real policy data.
- The model choice follows simple rules, so a tricky but short question still goes to the cheap model.
- Single backend instance.
- No user accounts. The rate limits slow abuse down but don't stop it: anyone who knows the backend's address can still ask questions. They are kept in memory, so they start over when the server restarts.

## What I learned

Building this taught me way more than reading about design patterns ever did — especially how clear boundaries keep the messy provider-specific details out of the way as the system grows.

## License

[MIT](LICENSE). It covers the code, not the official insurance terms in `knowledge/`, whose sources are named at the top of each file.
