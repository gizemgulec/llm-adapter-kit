# llm-adapter-kit 🧩

Hey! 👋 This is a little project I built to really *understand* how to work with LLMs in a clean, provider-agnostic way — not just call an API and hope for the best.

The idea: build an AI layer that doesn't lock you into a single provider and doesn't make things up. Then wire it all the way up to a real mobile app.

## Demo

<img src="docs/assurance.png" width="300" alt="Sigorta AI Asistan mobile demo" />

## What it does

You ask an insurance question on your phone → the app hits a backend → the backend finds the relevant policy documents, picks a model that fits the question, and answers based on those documents. If it doesn't know, it says so instead of hallucinating.

## The architecture (and why)

- **Adapter pattern** — every LLM provider (Gemini, a mock for testing) is wrapped behind one shared `LLMProvider` interface. The rest of the app never knows *which* provider it's talking to. Swap providers → write one adapter, change nothing else.
- **Strategy** — the backend picks the Gemini model by how demanding the question is. If the answer needs at most one document, a fast, cheap model handles it; if it has to combine several, a stronger one does. The number of documents found decides, so choosing costs no extra LLM call.
- **Factory** — `ProviderFactory` builds a provider by name (`"gemini"`, `"mock"`). A small building block the backend doesn't use yet.
- **Orchestration** — chaining (multi-step pipelines), routing (classify a request, send it down the right path), and a multi-turn **agent loop** that uses the provider's native function calling to decide which tools to call. Tools are declared once in a provider-neutral format; the Gemini adapter translates them.
- **RAG** — embedding-based semantic search (Gemini embeddings + cosine similarity) finds the relevant documents *before* answering, so the model responds from real content and hallucinates far less. It matches by meaning, not keywords: "ön camım çatladı" still finds the windshield document. Answers cite their source documents. No matching doc? It says "I don't know."
- **Resilience** — retries transient errors (rate limits, 5xx, network) with exponential backoff, and fails fast on permanent ones like an invalid key. If a provider keeps failing, it falls back to the next one. If every provider is down, the app gets an honest "try again later", never a made-up answer. Every call has a time limit (30s for the model, 10s for embeddings), and a request that hangs is cancelled instead of keeping the user waiting.
- **Backend proxy** — the API key lives on the server, never on the device. The mobile app only ever talks to my own backend.
- **Streaming** — the answer appears on the phone as it's generated. Every provider can stream, the backend sends the answer chunk by chunk as NDJSON, followed by the sources it cites (`POST /ask/stream`), and the app reads it with `expo/fetch`. Fallback still works for streams, until the first chunk arrives.
- **Conversation** — follow-up questions work ("Is the windshield covered?" → "Is there a deductible?"). The app keeps the chat and sends recent turns with each question, so the backend stays stateless. A follow-up that doesn't name its topic is searched together with the recent questions.
- **React Native app** — a real Expo chat app that ties it all together, end to end.

## Tech

TypeScript · Node/Express · Google Gemini · React Native (Expo)

## Running it

```bash
# 1. Backend (needs a GEMINI_API_KEY in .env)
npx tsx server/index.ts

# 2. Mobile app
cd mobile
cp .env.example .env.local   # then set your computer's local IP in it
npx expo start

# Tests (no API key or network needed)
npm test

# Evals: ask the real pipeline questions with known answers (needs the API key, uses quota)
npm run eval
```

## Current limitations

- Only one real provider (Gemini) so far. The fallback switches between two Gemini models, so it doesn't help if Gemini itself is down. The Mock is used for testing only.
- The knowledge base is a small in-memory set of documents, not a vector database.
- The backend exposes the RAG flow; chaining, routing and the agent are runnable examples that aren't served by the API yet.
- The model choice looks only at how many documents were found, so a tricky question about a single document still goes to the cheap model.
- Single backend instance.
- Sources are the documents the answer cites, so an answer that forgets to cite shows no sources.

## What I learned

Building this taught me way more than reading about design patterns ever did — especially how the same abstractions (adapter, strategy) keep the messy provider-specific details out of the way as the system grows.
