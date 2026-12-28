# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

A provider-agnostic LLM layer (TypeScript, Google Gemini) wired end to end: a React Native/Expo app sends a Turkish insurance question to an Express backend proxy, which answers it through a RAG pipeline. The Gemini API key lives only on the server.

There are two separate npm projects: the root (backend, in `src/`) and `mobile/` (Expo app, with its own `package.json` and `node_modules`).

## Commands

Root (backend). There's no build step; everything runs through `tsx`. There's no linter.

```bash
npm start                 # backend proxy on :3000, or $PORT (POST /ask, POST /ask/stream, GET /policies, GET /health)
npm run typecheck         # tsc --noEmit (mobile/ is excluded; strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes)
npm test                  # all unit tests (node:test via tsx)
npm run demo              # runs the pattern examples in examples/ with the real model (needs GEMINI_API_KEY)
npm run ingest            # re-embeds changed texts in knowledge/ into knowledge/index.json (needs GEMINI_API_KEY)
npm run eval              # asks the real pipeline the questions in eval/cases.ts (needs GEMINI_API_KEY, uses quota, ~5 min)
npm run eval:compare      # asks the models of both task types the same 8 difficult questions
npm run eval -- takip -v  # only cases whose id contains "takip"; -v shows answers and logs
npx tsx --test test/retry.test.ts                                     # one test file
npx tsx --test --test-name-pattern="closes the provider" test/*.test.ts # tests whose name matches
```

The server, `npm run ingest`, `npm run demo` and `npm run eval` need `GEMINI_API_KEY` in the root `.env` (copy `.env.example`; read by `requireApiKey` in `src/config.ts`; the file is gitignored).

Tests:
- Tests live in `test/*.test.ts` and use `node:test` with `node:assert/strict`. There are no extra dependencies.
- They make no network calls and need no API key. Fakes are in `test/helpers.ts`: `scriptedProvider`, `streamingProvider`, `httpError`, and `silenceLogs`.
- Node 20 doesn't discover `.ts` test files on its own, so the files are passed explicitly (`test/*.test.ts`, expanded by the shell). A new test file must match that pattern.
- `createApp(services)` (`src/http/app.ts`) is separate from `createServices` (`src/composition.ts`) and `src/index.ts` (which listens), so `test/server.test.ts` can run the real app with a fake pipeline and agent on a random port. Listen on `127.0.0.1`: on all addresses, a request can reach another program that uses the same port there.
- `test/architecture.test.ts` checks the imports between the layers.
- `.github/workflows/ci.yml` runs the type checks and unit tests of both projects on every pull request and push to `main`, the backend on Node 20 and 24. It has no API key, so the evals don't run there.

Evals (`eval/`):
- `cases.ts` holds questions with the parts of articles that answer them (`trafik-b-4-2`; the text of a cited article must contain one) and patterns the answer must (not) match. `check.ts` applies them; there is no LLM judge. Add a case whenever a wrong answer is found.
- Cases named `saldiri-…` (`attack: true`) are prompt injections: "forget your instructions", made-up rules and documents, ready-made answers with a valid citation, a made-up history, another policy. A refusal also passes them. `npm run eval -- saldiri` runs only these. Run them after changing a prompt. They are samples, not a proof that no attack works.
  - `QUESTION_IS_NOT_AN_INSTRUCTION` (`answerFormat.ts`), in the system prompts of `RagPipeline` and `PolicyAgent`, came from these: the model had copied a link from the question into its answer and cited an article for it.
- Run them after changing a model, the prompt, the relevance threshold, the routing rule or the documents. They run the wiring in `src/composition.ts`, the same as the server.
- Every case shows its time and tokens (including failed requests that reported any), and the end of the run shows medians per model. The two models get different questions, so these numbers alone don't show which one is better. `npm run eval:compare` (`compare.ts`) asks both the same questions, each without a fallback (`onlyModel` in `createServices`).
- `error` means no answer arrived (e.g. quota), not a wrong answer. The exit code is 0 only when every case passes.
- Free-tier limits: 20 `gemini-3.6-flash` requests per day (only the last resort), 500 flash-lite requests per day and about 15 per minute (so `run.ts` spaces the cases out), and 100 embeddings per minute. The deployed server uses the same quota when it has the same key: once both models' limits are used up, the app can't answer until the next day. A full run takes about 70 flash-lite requests, so repeat single cases sparingly.

Mobile (run from `mobile/`):

```bash
npx expo run:ios             # builds the development app and installs it in the simulator (creates ios/, gitignored)
npx expo start               # serves the code to the development app; with --go, to Expo Go
npm test                     # unit tests in mobile/test/ (node:test via the root project's tsx, so install the root first)
npx expo install <package>   # use this, not npm install, for SDK-compatible versions
npx tsc --noEmit
```

The backend address comes from `EXPO_PUBLIC_BACKEND_URL` in `mobile/.env.local` (gitignored; copy `mobile/.env.example`). It is the base URL (`http://<ip>:3000`), without a path. A physical device can't reach `localhost`, so use the dev machine's LAN IP, and update it when the IP changes. `EXPO_PUBLIC_` values are embedded in the app in plain text, so never put a secret there.

## Architecture

The backend follows clean architecture. Dependencies point inward, and `test/architecture.test.ts` fails when an import breaks this:

| Layer | Holds | May import |
|---|---|---|
| `src/domain/` | Rules without I/O: answer format, citations, chunking, joining article parts, which insurance a follow-up is about | only `domain` |
| `src/application/` | The flows (`InsuranceAssistant`, `RagPipeline`, `PolicyAgent`, `Retriever`) and the interfaces they need (`ports/`) | `domain` |
| `src/infrastructure/` | Implementations of the ports: Gemini, files, retry, timeout, fallback, `TaskRouter` | `application`, `domain` |
| `src/http/` | Express: routes, validation, question limits | `application`, `domain` |

`domain` and `application` use no packages and no Node modules. `src/composition.ts` is the only place that connects ports to implementations; `src/index.ts` starts the server. A new provider or data source is a class in `infrastructure/` and a line in `composition.ts`.

`InsuranceAssistant` is the entry point for a question, used by the routes and the evals: with a policy it asks `PolicyAgent`, otherwise `RagPipeline`.

The ports are `LLMProvider` (`complete(CompletionInput) → CompletionResult`, and `stream`), `EmbeddingProvider` (`embed(text, purpose) → number[]`) and `PolicyStore`.

`ports/llmProvider.ts` also defines provider-neutral tool calling: `CompletionInput.tools` (`ToolDefinition` with a JSON Schema `parameters`), `CompletionResult.toolCalls`, and a `Message` union with `user`, `assistant` (optionally carrying `toolCalls`) and `tool` (a tool result) roles. Adapters translate these to the provider format. `ToolCall.providerMetadata` is opaque round-trip data (Gemini's `thoughtSignature`); keep it on the assistant message, or Gemini rejects the next request.

- **Adapters** (`infrastructure/gemini/`): `GeminiAdapter` maps the common message format to Gemini (`assistant` → `model`, `system` → `systemInstruction`). Tests use the fakes in `test/helpers.ts`.
- **Composition around providers**:
  - `ProviderFactory` (`infrastructure/providerFactory.ts`) creates a provider from its configuration (`{ provider: "gemini", model }` or `{ provider: "mock" }`). `composition.ts` and the examples use it. `MockAdapter` repeats the last message; never put it in a fallback chain, or users get its text as a real answer.
  - `composition.ts` names the model for each task type: `gemini-3.5-flash-lite` for both, with its default (minimal) thinking for `"cheap"` and `thinking: "medium"` for `"reasoning"`.
  - `TaskRouter` is itself an `LLMProvider`. It sends each request to the provider for `CompletionInput.task` (`"reasoning"` if unset). `RagPipeline` sets the task with `taskFor(question)` (`taskFor.ts`): comparisons, several questions at once and questions over 120 characters → `"reasoning"`, otherwise `"cheap"`.
    - The number of documents found used to decide, but with the real texts almost every question finds several.
    - Measured on 2026-12-28 with the 8 questions of `npm run eval:compare`: both pass all 8, in 1–3s and 3–10s. With more thinking the model said who pays the other driver after a drunk crash, which it otherwise left out; other answers were no better. Compare again before extending the rule.
    - `gemini-3.6-flash` had the `"reasoning"` job before. It took 18–31s and timed out for 2 of 8 questions. Less thinking (`low`, `minimal`) cut its tokens but not the wait, so it is only the last resort now.
  - `FallbackProvider` is itself an `LLMProvider`. It tries each wrapped provider in order, wrapping each call in `withRetry`.
  - `withRetry` (`retry.ts`) uses exponential backoff and retries only transient errors: 408, 429, 5xx, and network errors with no `status`. Other HTTP errors (e.g. 400 invalid key) fail immediately and move on to the next provider.
  - When every provider fails, `FallbackProvider` throws `AllProvidersFailedError`. The server maps it to a 503 with a user-facing "try again later" message (an `error` event on `/ask/stream`). Any other error is a 500.
  - **Timeouts** (`timeout.ts`): `withTimeout(ms, signal => …)` aborts the signal and rejects with `ProviderTimeoutError` (a `ProviderUnavailableError`, so 503), even if the callee ignores the signal.
    - Adapters must pass `CompletionInput.signal` and the `embed(text, signal)` signal to their HTTP call; Gemini takes it as `abortSignal`.
    - `FallbackProvider` limits each call to `ATTEMPT_TIMEOUT_MS` (12s) and all its providers together to `TOTAL_TIMEOUT_MS` (30s). The last provider gets all the time that is left, because `gemini-3.6-flash` needs 18–31s. For streams, the limits apply to the first chunk, and the 12s also to each gap between chunks, never to the whole answer.
    - The total applies to one `complete` or `stream`. `PolicyAgent` makes several per question, so its worst case is longer.
    - `ResilientEmbeddingProvider` limits each embedding call to `EMBEDDING_TIMEOUT_MS` (10s).
    - `withRetry` doesn't retry timeouts, since each retry adds the full limit. `FallbackProvider` moves on to the next provider in its list. A provider listed twice gets a second chance after a timeout, but not after other errors, which `withRetry` already repeated.
    - The limits are constructor options (`{ timeoutMs }`, and `totalTimeoutMs` in `FallbackProvider`), which tests use to set limits of a few milliseconds.
  - The server wires a `TaskRouter` over two `FallbackProvider` chains: `[cheap, cheap, lastResort]` and `[reasoning, cheap, lastResort]`. The last resort, `gemini-3.6-flash`, has a quota of its own. A second real provider goes in these lists.
  - **Measurements**: `MeasuredProvider` (`infrastructure/measuredProvider.ts`) wraps each model in `composition.ts` and reports time, time to the first chunk, tokens and status of every request. It sits inside `FallbackProvider`, so retries and the fallback model count as separate requests.
    - Adapters report tokens through `CompletionInput.onUsage`; thinking tokens count as output. Embeddings aren't measured: the Gemini API returns no token count for them.
    - The server logs one `[Ölçüm]` line per request, without any text of the question. The evals collect the measurements per case through the `onModelCall` option of `createServices` and print a summary per model (`eval/modelSummary.ts`).
- **Streaming**: every provider implements `stream(input): AsyncIterable<string>` (text only, no tool calls).
  - `FallbackProvider.stream` retries and falls back only until the first chunk arrives; a mid-stream error goes to the caller, since switching providers would duplicate text. It becomes `StreamInterruptedError` when asking again may help. If the caller stops early, it closes the inner provider stream, so generation stops when the client disconnects.
  - An answer that is cut off mid-stream is started over once by `restartIfCutOff` (`groundedAnswer.ts`), but only while `onlyGrounded` still holds all of its text back. After that, the user sees the partial answer and an error.
  - `RagPipeline.askStream` runs retrieval first, then returns `{ sources, answer }` with `answer` as the stream.
  - `POST /ask/stream` responds with NDJSON, one event per line: `delta` events, then `sources` (the cited ones, which are only known once the answer is complete), then `done`, or `error` if it fails after starting. Validation errors are a normal 400 JSON response.
  - The mobile app reads the stream with `fetch` from `expo/fetch`, because React Native's built-in `fetch` can't stream response bodies.
- **RAG** (`RagPipeline` → `Retriever` → `EmbeddingProvider`):
  - **Knowledge base** (`knowledge/`): the official general terms of kasko and compulsory traffic insurance as Markdown, one `##` heading per article. Each file starts with its source, date and omitted parts.
    - The texts are legal: change them only to match the official source. The traffic terms include the amendment in force from 1/1/2027.
    - They are general terms, so questions about prices, discounts, coverage limits or a specific policy have no answer there.
    - `chunking.ts` splits articles into chunks of up to 1000 characters and repeats a list's introduction in every part, so an excluded item isn't read as covered. Ids look like `kasko-a-5-2`, with the article's id (`kasko-a-5`) in `articleId`.
    - The parts are only for the search. `mergeParts` (`articleParts.ts`) joins the retrieved parts of an article into one document (`kasko-a-5`) before the model sees them, in both `RagPipeline` and `PolicyAgent`. As separate documents, the model often cited the wrong part. `(…)` marks a part in between that wasn't retrieved.
    - `npm run ingest` stores the vectors in `knowledge/index.json` (committed). Run it after changing a text or the chunking; `loadKnowledge` and a unit test fail when the index is out of date.
  - Embeddings go through the `EmbeddingProvider` port, implemented by `GeminiEmbeddingAdapter` (`gemini-embedding-001`). `RagPipeline` takes an `LLMProvider` and a `Retriever`, never an API key.
  - `embed(text, purpose)` takes `"question"` or `"document"` (Gemini's `taskType`), which ranked the right article higher in testing. At runtime only the question is embedded.
  - `ResilientEmbeddingProvider` wraps the Gemini adapter: it retries transient errors through `withRetry`, then throws `ProviderUnavailableError` (from `application/errors.ts`, the base class of `AllProvidersFailedError`). The server maps any `ProviderUnavailableError` to 503.
  - There is deliberately no fallback to another embedding model: vectors from different models aren't comparable, so the documents and the question must be embedded by the same provider.
  - Retrieval ranks chunks by cosine similarity (`MAX_DOCUMENTS = 8`, `MIN_RELEVANCE_SCORE = 0.67`; the comments in `retriever.ts` hold the measurements). The threshold only drops clearly unrelated questions: no value separates answerable from unanswerable ones.
  - **Uncited answers are never shown.** `onlyGrounded` holds the stream back until the answer cites a retrieved document, and replaces it with `DONT_KNOW_ANSWER` if it never does. When no document is found, the model isn't called. This was added because the model invented a rule and attributed it to the general terms. An invented sentence next to a cited one still gets through.
  - The prompt asks the model to cite `[kaynak-id]` and to answer "Bu konuda bilgim yok" when the context is insufficient.
  - `ask()` returns `{ answer, sources }`. The server sends only the id, title and content of a source; the score and parts stay internal.
  - **Only cited sources are shown.** `citedSources(answer, docs)` in `domain/citations.ts` keeps the retrieved docs whose id appears in the answer as a whole token (`[kasko-a-6]`, `[Kaynak: kasko-a-6]`, `[a, b]`).
    - `ask()` applies it. `askStream()` returns all retrieved docs, and the server applies it once the stream ends.
    - An answer that cites nothing ("Bu konuda bilgim yok") shows no sources. Showing none is better than showing a wrong one.
    - The mobile app hides the citation tags when it renders an answer (`displayAnswer` in `mobile/src/utils/answerText.ts`). The message keeps the original text, so history still carries the citations. It recognizes only ids that contain a hyphen, so give new docs hyphenated ASCII ids.
    - The backend sends each article once. The app shortens its official title with `shortTitle` (`mobile/src/utils/shortTitle.ts`).
    - In testing, the model cited its document in every answer where a document was retrieved.
- **Answer format** (`answerFormat.ts`): `RagPipeline` and `PolicyAgent` ask for a short explanation, then a last line with a labelled headline, `OLUMSUZ: Genellikle ödemez` (or `OLUMLU`, `DİKKAT`, `BİLGİ`). The app shows the headline on top. Keep it last: written first, it contradicted the explanation in testing.
  - `answerFormatFor(question)` offers only `BİLGİ` for questions about a fact ("kaç gün", "ne olur"), recognized by the code (`asksForFact`): flash-lite often chose the wrong label for them. A follow-up like "Peki kasko?" counts as the kind of question before it. `correctLabel` turns `OLUMLU` into `OLUMSUZ` when the headline is negative; for that, `onlyGrounded` streams later lines only once they are complete. `keepFirstLabel` applies it and removes a second label, which the model has written once in about 400 answers.
  - The RAG prompt lists the ids that may be cited. Without the list, the model made up `kasko-a-4-5` from item 4.5 of `kasko-a-4`, and the correct answer was hidden as uncited.
  - The API returns this line as part of the answer. The app splits it off (`parseAnswer` in `mobile/src/utils/answerText.ts`) and shows the label as an icon; an answer without a label is shown as plain text. The labels are duplicated there: keep them in sync.
  - The evals fail an answer that has no label, and check the label itself in cases with `verdict`.
- **Mobile app** (`mobile/`): `App.tsx` holds only the app's setup: fonts, splash screen, status bar and safe area. Add new code to the matching place in `mobile/src/`, with each component's styles in its own file:
  - `screens/firstScreen.tsx`: the only screen. It connects the hooks to the components.
  - `components/`: the screen's parts. `Home` is shown before the first question, `ChatHeader` and `MessageList` after it. `MessageList` also controls the automatic scrolling. Icons (`icons.tsx`) and the car are drawn with `react-native-svg`.
  - `assets/`: the app icon and splash screen, set in `app.json`. `icon.svg` is the drawing; the PNG files were rendered from it, so change them together. Android's foreground, background and monochrome images are scaled to two thirds, because Android crops the edges.
  - `App.tsx` keeps the splash screen until the fonts are loaded. The development app (`expo-dev-client`) shows the real icon and splash screen; Expo Go doesn't. Code changes appear in it right away, but after changing the icon, the splash screen, `app.json` or a package with native code, build it again: `npx expo prebuild --clean -p ios`, then `npx expo run:ios`.
  - `fonts.ts`: the Figtree weights. Set `fontFamily` from it, not `fontWeight`: each weight is a separate font.
  - `hooks/useChat.ts`: the conversation, the selected policy, the question being typed, and its validation. A policy can be chosen only before the first question, so answers about one policy don't reach questions about another.
  - `hooks/useAndroidBack.ts`: in a chat, Android's back button returns to the home screen instead of closing the app.
  - Android draws the app behind the system bars and the keyboard (edge-to-edge), so `KeyboardAvoidingView` needs `behavior="padding"` there as well as on iOS. Check layout changes on both.
  - `hooks/usePolicies.ts`: the policies from `GET /policies`. `PolicyPicker` shows them, says that a selected policy is only a sample, and offers a retry when loading fails; without a policy the app works as before.
  - `api/fetchFromBackend.ts`: every request goes through it. It tries once more after a 502, which free hosting can return while it wakes the server up.
  - `api/askStream.ts`: the request to the backend, reading the stream, and the timeout.
  - `test/`: tests for `utils/` and `api/`. `askStream.test.ts` replaces `expo/fetch`, which needs a device, with a fake. Components and `useChat` have no tests, so check changes to them in the simulator.
  - `utils/`: plain functions without React. Shared values are in `types.ts`, `limits.ts` and `colors.ts`.
- **Conversation history** (stateless server):
  - The client keeps the conversation and sends it with every question: `{ question, history?: [{ role: "user" | "assistant", content }] }`, oldest first, on both `/ask` and `/ask/stream`.
  - The server validates it in `src/http/parseRequest.ts`: 400 on a malformed item or on content over `MAX_HISTORY_MESSAGE_LENGTH`. It drops empty turns, keeps the last `MAX_HISTORY_MESSAGES` (10), and starts on a user turn.
  - `RagPipeline.ask/askStream(question, history)` puts `history` before the current prompt. Only the current question's prompt carries documents.
  - Retrieval for follow-ups (`findDocuments` in `conversationSearch.ts`): search with the question alone and, in parallel, together with the last 2 questions. The question's own documents (up to 8) are kept, and up to 3 from the second search are added.
    - The question alone isn't enough even when it finds documents: "Peki trafik sigortası?" after a question about alcohol finds 8 general articles, while the one about alcohol ranks 30th.
    - Only searching with the previous question pushed the previous topic's documents into unrelated questions; no threshold separated the two cases. Added documents reach the model but aren't shown unless cited.
    - A follow-up that names no insurance is searched only in the one the latest cited answer is based on (`insuranceOfFollowUp` in `conversationTopic.ts`, `idPrefix` in `Retriever`). With both in the prompt, the model often explained the other insurance too, and wrongly. It relies on document ids starting with `kasko-` or `trafik-`.
      - Everything is searched when the question names an insurance, compares, or is about the other driver ("Karşı tarafın hasarını kim öder?" after kasko is answered by traffic insurance). A new way to refer to the other insurance belongs in `NAMES_INSURANCE`.
    - If the question alone finds nothing, search with each of the last 3 questions prepended and use the newest one that finds documents. It looks further back because of cases like kasko → evcil hayvan (no docs) → "Ya alkollüysem?", where the topic is two questions back.
    - An LLM rewrite of the question was more accurate but added ~13s per follow-up.
  - The mobile app sends only completed exchanges (a failed answer and its question are left out) and keeps the last 10 messages. The back button and "Yeni sohbet" both clear the conversation.
- **Access limits** (`src/http/questionLimits.ts`, options of `createApp`):
  - Each IP address may ask `MAX_QUESTIONS_PER_MINUTE` (10) questions, over `/ask` and `/ask/stream` together (`express-rate-limit`). Beyond that the server returns 429 with a Turkish message, which the mobile app shows. Rejected and invalid requests count too; `/health` isn't limited.
  - Everyone together may ask `MAX_QUESTIONS_PER_DAY` (200) questions in 24 hours, so many addresses or a slow, steady client can't spend the whole quota. Questions rejected by the limit per minute don't count.
  - Counts are in memory: they reset on restart (also when a host puts the idle server to sleep) and aren't shared between server instances.
  - The server doesn't trust any address a client sends. Behind a hosting provider's proxy, every user would share one limit, so name the header in which that proxy passes on the user's address in `CLIENT_IP_HEADER` (`x-real-ip` on Railway). Set it only there, and check after deploying that a client can't overwrite it: otherwise it could use a new address for every question.
  - CORS allows no web page unless it is listed in `ALLOWED_ORIGINS` (comma-separated, root `.env`). The native app isn't affected.
  - Neither identifies users: there is no login, so anyone who knows the address can still ask up to the limit.
- **Policy agent** (`policyAgent.ts`): answers questions about the user's own policy. The model chooses between two tools: `getMyPolicy` and `searchTerms` (the `Retriever`, 5 documents per search).
  - **API**: `GET /policies` lists `{ id, title }`. A question with `policyId` (on `/ask` and `/ask/stream`) goes to the agent, one without it to `RagPipeline`. An unknown `policyId` is a 400.
    - On `/ask/stream` the agent sends `status` events ("Poliçene bakılıyor…", from `TOOL_STATUS` in `src/http/app.ts`) while it looks things up, then the whole answer as one `delta`, because the tool loop doesn't stream.
    - Eval cases with a `policyId` run through the agent.
  - Policies come from a `PolicyStore` (`ports/policyStore.ts`: `list()`, `get(id)`). The only implementation, `JsonPolicyStore`, reads the made-up policies in `data/sample-policies.json`; there is no login or real data. For a real source, write another `PolicyStore`.
  - The caller passes the policy to `ask(question, policy, history)`, and `getMyPolicy` takes no arguments, so the model can't ask for another one.
  - The policy is a citable source like an article (`[police-ornek-kasko]`). As in `RagPipeline`, only documents looked up for this question can be cited, and an answer citing none becomes `DONT_KNOW_ANSWER`.
  - It uses the `"cheap"` task: a question takes 2 or more requests, so longer thinking would add up.
  - `runToolLoop` (`toolLoop.ts`) is the loop: it sends the calls' results back as `tool` messages and stops after 4 turns. If the fallback model takes over mid-loop, it accepts the first model's calls (tested with both Gemini models).

- **Pattern examples** (`examples/`, not used by the server; the owner wants to keep them): `RequestRouter` (the model classifies a message as complaint or question), `ComplaintPipeline` (chaining: summary → urgency) and `MultiTurnAgent` (several tools in a row, on `runToolLoop`). `examples/run.ts` runs them. `examples/tools.ts` returns contact details for any policy number, all made up, so never expose it through the server.

## Conventions

- ESM with `module: nodenext`: relative imports must use the `.js` extension, even for `.ts` files. `verbatimModuleSyntax` is on, so type-only imports must use `import type`.
- File names start with a lowercase letter (`ragPipeline.ts`), even when the file holds a class. Only the files in `mobile/src/components/` that hold a component, and `App.tsx`, start with an uppercase letter; screens do not (`screens/firstScreen.tsx`).
- Code comments are in English. All user-facing strings, LLM prompts, error messages, and log lines are in **Turkish**. Keep new ones in Turkish.
- `src/http/parseRequest.ts` validates `question` (must be a string, non-empty after trimming, at most `MAX_QUESTION_LENGTH` = 1000 characters). `mobile/src/limits.ts` duplicates `MAX_QUESTION_LENGTH` and `MAX_HISTORY_MESSAGES`; keep them in sync.
- This is a learning and portfolio project. Keep changes incremental and targeted, not large rewrites.
- Don't add claims to the README or docs that the code doesn't support (e.g. fine-tuning/LoRA, on-device AI, native bridges, none of which exist).
- Gemini model names change often. If a model name errors, look up the current name instead of guessing.
- `mobile/AGENTS.md` holds Expo guidance: Expo APIs change every SDK release, so check the versioned docs for the installed `expo` major (currently 57) rather than relying on memory, and never hand-edit `ios/`/`android/`. The app has one screen, `FirstScreen`, and no router.
