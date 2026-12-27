/// <reference types="node" />
import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { Source } from "../src/types";

type FakeFetch = (url: string, init: { body: string; signal: AbortSignal }) => Promise<Response>;
let fakeFetch: FakeFetch;

// expo/fetch needs a device, so a fake takes its place in the module cache. This must happen before
// askStream is loaded; that is why it is loaded with require() below instead of an import.
const expoFetch = require.resolve("expo/fetch");
require.cache[expoFetch] = {
  id: expoFetch,
  filename: expoFetch,
  loaded: true,
  exports: { fetch: (...args: Parameters<FakeFetch>) => fakeFetch(...args) },
} as unknown as NodeJS.Module;
process.env.EXPO_PUBLIC_BACKEND_URL = "http://sunucu:3000/";
const { askStream } = require("../src/api/askStream") as typeof import("../src/api/askStream");

const source: Source = { id: "kasko-a-6", title: "A.6", content: "Muafiyet", score: 0.8 };
const line = (event: object) => JSON.stringify(event) + "\n";

// A response whose body arrives in exactly these pieces.
function streaming(pieces: (string | Uint8Array)[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(typeof piece === "string" ? encoder.encode(piece) : piece);
        controller.close();
      },
    })
  );
}

// Asks a question and records what arrived, even when askStream throws.
function ask(policyId?: string) {
  const received = { statuses: [] as string[], text: "", sources: [] as Source[] };
  const done = askStream({ question: "Muafiyet nedir?", history: [{ role: "user", content: "Kasko?" }], policyId }, {
    onStatus: (text) => received.statuses.push(text),
    onText: (text) => (received.text += text),
    onSources: (sources) => (received.sources = sources),
  });
  return { received, done };
}

afterEach(() => mock.timers.reset());

describe("askStream", () => {
  it("sends the question and the history to the backend", async () => {
    let request: unknown;
    fakeFetch = async (url, init) => {
      request = { url, body: JSON.parse(init.body) };
      return streaming([line({ type: "done" })]);
    };
    await ask().done;
    assert.deepEqual(request, {
      url: "http://sunucu:3000/ask/stream",
      body: { question: "Muafiyet nedir?", history: [{ role: "user", content: "Kasko?" }] },
    });
  });

  it("sends the selected policy and reports what the backend is doing", async () => {
    let body: { policyId?: string } = {};
    fakeFetch = async (_url, init) => {
      body = JSON.parse(init.body);
      return streaming([
        line({ type: "status", text: "Poliçene bakılıyor…" }),
        line({ type: "delta", text: "5.000 TL" }) + line({ type: "done" }),
      ]);
    };
    const { received, done } = ask("police-ornek-kasko");
    await done;
    assert.equal(body.policyId, "police-ornek-kasko");
    assert.deepEqual(received, { statuses: ["Poliçene bakılıyor…"], text: "5.000 TL", sources: [] });
  });

  it("reports the text and the sources", async () => {
    fakeFetch = async () =>
      streaming([
        line({ type: "delta", text: "Poliçede " }) + line({ type: "delta", text: "yazar." }),
        line({ type: "sources", sources: [source] }) + line({ type: "done" }),
      ]);
    const { received, done } = ask();
    await done;
    assert.deepEqual(received, { statuses: [], text: "Poliçede yazar.", sources: [source] });
  });

  it("handles events and characters split between chunks", async () => {
    const bytes = new TextEncoder().encode(line({ type: "delta", text: "ğüşiöç" }) + line({ type: "done" }));
    fakeFetch = async () => streaming([...bytes].map((byte) => Uint8Array.of(byte)));
    const { received, done } = ask();
    await done;
    assert.equal(received.text, "ğüşiöç");
  });

  it("throws the server's message when the request is rejected", async () => {
    fakeFetch = async () => Response.json({ error: "Çok fazla soru sordunuz." }, { status: 429 });
    await assert.rejects(ask().done, { message: "Çok fazla soru sordunuz." });
  });

  it("throws the status when the error response isn't JSON", async () => {
    fakeFetch = async () => new Response("<html>", { status: 500 });
    await assert.rejects(ask().done, { message: "Sunucu hatası: 500" });
  });

  describe("when the server is waking up (502)", () => {
    // Answers the requests with these responses in turn, and skips the wait between them.
    async function askWhile(...responses: Response[]) {
      mock.timers.enable({ apis: ["setTimeout"] });
      let calls = 0;
      fakeFetch = async () => responses[calls++]!;
      const { received, done } = ask();
      const result = done.then(() => "", (err: Error) => err.message);
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(calls, 1, "waits before asking again");
      mock.timers.tick(2_000);
      return { error: await result, text: received.text, calls };
    }
    const asleep = () => new Response("<html>", { status: 502 });

    it("asks again after 2 seconds", async () => {
      const answer = streaming([line({ type: "delta", text: "Evet" }) + line({ type: "done" })]);
      assert.deepEqual(await askWhile(asleep(), answer), { error: "", text: "Evet", calls: 2 });
    });

    it("asks again only once", async () => {
      const result = await askWhile(asleep(), asleep());
      assert.deepEqual(result, { error: "Sunucu hatası: 502", text: "", calls: 2 });
    });
  });

  it("throws the message of an error event, after the text that arrived", async () => {
    fakeFetch = async () => streaming([line({ type: "delta", text: "Yarım" }), line({ type: "error", error: "Olmadı." })]);
    const { received, done } = ask();
    await assert.rejects(done, { message: "Olmadı." });
    assert.equal(received.text, "Yarım");
  });

  it("throws when the connection ends before the answer is complete", async () => {
    fakeFetch = async () => streaming([line({ type: "delta", text: "Yarım" })]);
    await assert.rejects(ask().done, { message: "Bağlantı yarıda kesildi, cevap eksik olabilir." });
  });

  it("passes on network errors", async () => {
    fakeFetch = async () => {
      throw new Error("Ağ hatası");
    };
    await assert.rejects(ask().done, { message: "Ağ hatası" });
  });

  it("gives up after 60 seconds without a response and cancels the request", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    let signal: AbortSignal | undefined;
    fakeFetch = (_url, init) =>
      new Promise((_, reject) => {
        signal = init.signal;
        init.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const { done } = ask();
    const rejected = assert.rejects(done, { message: /Sunucu zamanında cevap vermedi/ });
    mock.timers.tick(59_999);
    assert.equal(signal?.aborted, false);
    mock.timers.tick(1);
    assert.equal(signal?.aborted, true);
    await rejected;
  });

  it("restarts the 60 seconds with every event", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    let body!: ReadableStreamDefaultController<Uint8Array>;
    let signal!: AbortSignal;
    fakeFetch = async (_url, init) => {
      signal = init.signal;
      return new Response(new ReadableStream<Uint8Array>({ start: (controller) => void (body = controller) }));
    };
    const send = async (event: object) => {
      body.enqueue(new TextEncoder().encode(line(event)));
      await new Promise((resolve) => setImmediate(resolve)); // let askStream read it
    };
    const { received, done } = ask();
    await new Promise((resolve) => setImmediate(resolve));

    mock.timers.tick(50_000);
    await send({ type: "delta", text: "a" });
    mock.timers.tick(50_000);
    assert.equal(signal.aborted, false);
    await send({ type: "done" });
    body.close();
    await done;
    assert.equal(received.text, "a");
  });
});
