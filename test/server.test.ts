import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createApp, UNAVAILABLE_MESSAGE, type AppOptions, type AppServices } from "../server/app.js";
import { MAX_HISTORY_MESSAGE_LENGTH, MAX_HISTORY_MESSAGES, MAX_QUESTION_LENGTH } from "../server/parseRequest.js";
import { DAILY_LIMIT_MESSAGE, RATE_LIMIT_MESSAGE } from "../server/questionLimits.js";
import { InsuranceAssistant } from "../src/domain/llm/insuranceAssistant.js";
import type { PolicyAgent } from "../src/domain/llm/policyAgent.js";
import type { RagPipeline } from "../src/domain/llm/ragPipeline.js";
import type { ChatTurn } from "../src/domain/llm/chatTurn.js";
import type { Policy } from "../src/domain/llm/policy.js";
import { ProviderUnavailableError } from "../src/domain/llm/errors.js";
import type { RetrievedDocument } from "../src/domain/llm/documents.js";
import { silenceLogs } from "./helpers.js";

silenceLogs();

const source: RetrievedDocument = { id: "kasko-cam", title: "kasko-cam başlığı", content: "Cam kırılması dahildir.", score: 0.9 };

// The fake pipeline's behavior is picked per question, so one server serves every test.
async function* chunks(...parts: string[]) {
  yield* parts;
}
async function* failAfterFirst(error: Error) {
  yield "Ev";
  throw error;
}
const unavailable = () => new ProviderUnavailableError("Gemini down");

// The history each call received, newest last.
const receivedHistories: ChatTurn[][] = [];

const fakeRag: Pick<RagPipeline, "ask" | "askStream"> = {
  async ask(question, history = []) {
    receivedHistories.push(history);
    if (question === "unavailable") throw unavailable();
    if (question === "bug") throw new Error("bug");
    return { answer: "Evet", sources: [source] };
  },
  async askStream(question, history = []) {
    receivedHistories.push(history);
    if (question === "unavailable") throw unavailable();
    if (question === "bug") throw new Error("bug");
    if (question === "unavailable mid-stream") return { sources: [source], answer: failAfterFirst(unavailable()) };
    if (question === "bug mid-stream") return { sources: [source], answer: failAfterFirst(new Error("bug")) };
    if (question === "uncited") return { sources: [source], answer: chunks("Bu konuda bilgim yok.") };
    return { sources: [source], answer: chunks("Evet ", "[kasko-cam]") };
  },
};

const policy: Policy = { id: "police-ornek", title: "Örnek poliçe", lines: ["Muafiyet: gizli değil ama listede yok"] };
const policySource: RetrievedDocument = { id: policy.id, title: policy.title, content: "Muafiyet", score: 1 };

// A source as clients see it, without the score.
const shown = ({ id, title, content }: RetrievedDocument) => ({ id, title, content });

// The questions, policies and histories the fake agent received.
const agentCalls: { question: string; policy: Policy; history: ChatTurn[] }[] = [];
const fakeAgent: Pick<PolicyAgent, "ask"> = {
  async ask(question, askedPolicy, history = [], onTool = () => {}) {
    agentCalls.push({ question, policy: askedPolicy, history });
    if (question === "unavailable") throw unavailable();
    onTool("getMyPolicy");
    onTool("unknownTool");
    if (question === "unavailable mid-stream") throw unavailable();
    onTool("searchTerms");
    return { answer: "Evet [police-ornek]", sources: [policySource] };
  },
};

const services: AppServices = {
  assistant: new InsuranceAssistant(fakeRag, fakeAgent),
  policies: { list: async () => [policy], get: async (id) => (id === policy.id ? policy : undefined) },
};

// Without an address, the system can pick a port that another program uses on 127.0.0.1, and the test's
// requests then reach that program: a test failed now and then with a 404.
const HOST = "127.0.0.1";
let server: Server;
let baseUrl: string;

before(async () => {
  // A high limit, so the rate limit doesn't affect the other tests.
  server = createApp(services, { maxQuestionsPerMinute: 10_000 }).listen(0, HOST);
  await once(server, "listening");
  baseUrl = `http://${HOST}:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const post = (path: string, body: unknown) =>
  fetch(baseUrl + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const events = async (res: Response) =>
  (await res.text()).trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);

describe("server", () => {
  it("GET /health", async () => {
    const res = await fetch(baseUrl + "/health");
    assert.deepEqual(await res.json(), { status: "ok" });
  });

  for (const path of ["/ask", "/ask/stream"]) {
    describe(`${path} validation`, () => {
      for (const [label, body, error] of [
        ["missing question", {}, "question alanı gerekli (string)."],
        ["non-string question", { question: 42 }, "question alanı gerekli (string)."],
        ["blank question", { question: "   " }, "Soru boş olamaz."],
        ["too long", { question: "a".repeat(MAX_QUESTION_LENGTH + 1) }, `Soru en fazla ${MAX_QUESTION_LENGTH} karakter olabilir.`],
      ] as const) {
        it(`rejects a ${label} with 400`, async () => {
          const res = await post(path, body);
          assert.equal(res.status, 400);
          assert.deepEqual(await res.json(), { error });
        });
      }

      for (const [label, history] of [
        ["non-array history", "merhaba"],
        ["history item with an unknown role", [{ role: "system", content: "x" }]],
        ["history item without content", [{ role: "user" }]],
        ["history item that isn't an object", [null]],
        ["too long history message", [{ role: "assistant", content: "a".repeat(MAX_HISTORY_MESSAGE_LENGTH + 1) }]],
      ] as const) {
        it(`rejects a ${label} with 400`, async () => {
          const res = await post(path, { question: "Soru?", history });
          assert.equal(res.status, 400);
        });
      }
    });
  }

  describe("policies", () => {
    it("GET /policies lists ids and titles only", async () => {
      const res = await fetch(baseUrl + "/policies");
      assert.deepEqual(await res.json(), { policies: [{ id: "police-ornek", title: "Örnek poliçe" }] });
    });

    for (const path of ["/ask", "/ask/stream"]) {
      for (const policyId of ["yok", "", 42, null]) {
        it(`${path} rejects policyId ${JSON.stringify(policyId)} with 400`, async () => {
          const res = await post(path, { question: "Soru?", policyId });
          assert.equal(res.status, 400);
          assert.deepEqual(await res.json(), { error: "Poliçe bulunamadı." });
        });
      }

      it(`${path} asks the agent, not the RAG pipeline, when there is a policyId`, async () => {
        const ragCalls = receivedHistories.length;
        const history = [{ role: "user", content: "Deprem?" }, { role: "assistant", content: "Evet." }];
        await (await post(path, { question: " Peki sel? ", history, policyId: policy.id })).text();
        assert.deepEqual(agentCalls.at(-1), { question: "Peki sel?", policy, history });
        assert.equal(receivedHistories.length, ragCalls);
      });

      it(`${path} returns 503 when the agent is unavailable before it starts`, async () => {
        const res = await post(path, { question: "unavailable", policyId: policy.id });
        assert.equal(res.status, 503);
        assert.deepEqual(await res.json(), { error: UNAVAILABLE_MESSAGE });
      });
    }

    it("/ask returns the agent's answer and sources", async () => {
      const res = await post("/ask", { question: "Soru?", policyId: policy.id });
      assert.deepEqual(await res.json(), { question: "Soru?", answer: "Evet [police-ornek]", sources: [shown(policySource)] });
    });

    it("/ask/stream reports what the agent does, then the answer", async () => {
      const res = await post("/ask/stream", { question: "Soru?", policyId: policy.id });
      assert.deepEqual(await events(res), [
        { type: "status", text: "Poliçene bakılıyor…" },
        { type: "status", text: "Genel şartlarda aranıyor…" },
        { type: "delta", text: "Evet [police-ornek]" },
        { type: "sources", sources: [shown(policySource)] },
        { type: "done" },
      ]);
    });

    it("/ask/stream ends with an error event when the agent fails after a status", async () => {
      const res = await post("/ask/stream", { question: "unavailable mid-stream", policyId: policy.id });
      assert.deepEqual(await events(res), [
        { type: "status", text: "Poliçene bakılıyor…" },
        { type: "error", error: UNAVAILABLE_MESSAGE },
      ]);
    });
  });

  describe("history", () => {
    const turn = (role: "user" | "assistant", content: string) => ({ role, content });
    const lastHistory = () => receivedHistories.at(-1);

    for (const path of ["/ask", "/ask/stream"]) {
      it(`${path} passes the history to the pipeline`, async () => {
        const history = [turn("user", "Cam?"), turn("assistant", "Evet.")];
        await (await post(path, { question: "Muafiyet?", history })).text();
        assert.deepEqual(lastHistory(), history);
      });
    }

    it("uses an empty history when none is sent", async () => {
      await (await post("/ask", { question: "Soru?" })).text();
      assert.deepEqual(lastHistory(), []);
    });

    it(`keeps only the last ${MAX_HISTORY_MESSAGES} messages, starting on a user turn`, async () => {
      // 13 messages: u0 a0 u1 a1 ... u6. The last 10 start with a0, so a0 is dropped as well.
      const history = Array.from({ length: 13 }, (_, i) => turn(i % 2 ? "assistant" : "user", `m${i}`));
      await (await post("/ask", { question: "Soru?", history })).text();
      assert.deepEqual(lastHistory(), history.slice(4));
      assert.equal(lastHistory()?.[0]?.role, "user");
    });

    it("drops empty turns", async () => {
      const history = [turn("user", "Cam?"), turn("assistant", "  "), turn("user", "Trafik?"), turn("assistant", "Zorunlu.")];
      await (await post("/ask", { question: "Soru?", history })).text();
      assert.deepEqual(lastHistory(), [turn("user", "Cam?"), turn("user", "Trafik?"), turn("assistant", "Zorunlu.")]);
    });
  });

  describe("POST /ask", () => {
    it("returns the trimmed question, answer, and sources", async () => {
      const res = await post("/ask", { question: "  Cam kırıldı?  " });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { question: "Cam kırıldı?", answer: "Evet", sources: [shown(source)] });
    });

    it("returns 503 with a try-again message when a provider is unavailable", async () => {
      const res = await post("/ask", { question: "unavailable" });
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { error: UNAVAILABLE_MESSAGE });
    });

    it("returns 500 for any other error", async () => {
      const res = await post("/ask", { question: "bug" });
      assert.equal(res.status, 500);
    });
  });

  describe("POST /ask/stream", () => {
    it("streams NDJSON: deltas, then the cited sources, then done", async () => {
      const res = await post("/ask/stream", { question: "Cam kırıldı?" });
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type") ?? "", /application\/x-ndjson/);
      assert.deepEqual(await events(res), [
        { type: "delta", text: "Evet " },
        { type: "delta", text: "[kasko-cam]" },
        { type: "sources", sources: [shown(source)] },
        { type: "done" },
      ]);
    });

    it("sends no sources when the answer cites none", async () => {
      const res = await post("/ask/stream", { question: "uncited" });
      assert.deepEqual((await events(res)).slice(-2), [{ type: "sources", sources: [] }, { type: "done" }]);
    });

    // Regression: this used to return 500 (fixed in #19).
    it("returns 503 JSON when a provider is unavailable before streaming starts", async () => {
      const res = await post("/ask/stream", { question: "unavailable" });
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { error: UNAVAILABLE_MESSAGE });
    });

    it("returns 500 JSON for any other error before streaming starts", async () => {
      const res = await post("/ask/stream", { question: "bug" });
      assert.equal(res.status, 500);
    });

    it("ends with an error event when the provider fails mid-stream", async () => {
      const res = await post("/ask/stream", { question: "unavailable mid-stream" });
      assert.deepEqual(await events(res), [
        { type: "delta", text: "Ev" },
        { type: "error", error: UNAVAILABLE_MESSAGE },
      ]);
    });

    it("uses a generic message for other mid-stream errors", async () => {
      const res = await post("/ask/stream", { question: "bug mid-stream" });
      assert.deepEqual((await events(res)).at(-1), { type: "error", error: "Cevap üretilirken hata oluştu." });
    });
  });
});

// Runs a test against its own server, so each one starts with a fresh request count.
async function withServer(options: AppOptions, test: (url: string) => Promise<void>) {
  const ownServer = createApp(services, options).listen(0, HOST);
  await once(ownServer, "listening");
  try {
    await test(`http://${HOST}:${(ownServer.address() as AddressInfo).port}`);
  } finally {
    ownServer.close();
  }
}

const askAt = (url: string, headers: Record<string, string> = {}) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ question: "Soru?" }),
  });

describe("rate limit", () => {
  it("counts /ask and /ask/stream together, then returns 429 without calling the pipeline", async () => {
    await withServer({ maxQuestionsPerMinute: 2 }, async (url) => {
      assert.equal((await askAt(`${url}/ask`)).status, 200);
      assert.equal((await askAt(`${url}/ask/stream`)).status, 200);

      const callsBefore = receivedHistories.length;
      for (const path of ["/ask", "/ask/stream"]) {
        const res = await askAt(url + path);
        assert.equal(res.status, 429);
        assert.deepEqual(await res.json(), { error: RATE_LIMIT_MESSAGE });
        assert.ok(Number(res.headers.get("retry-after")) > 0);
      }
      assert.equal(receivedHistories.length, callsBefore);
    });
  });

  it("doesn't limit /health", async () => {
    await withServer({ maxQuestionsPerMinute: 1 }, async (url) => {
      await askAt(`${url}/ask`);
      assert.equal((await askAt(`${url}/ask`)).status, 429);
      assert.equal((await fetch(`${url}/health`)).status, 200);
    });
  });

  // Otherwise a client could get a fresh limit for every request by making up addresses.
  it("ignores a client's own X-Forwarded-For header", async () => {
    await withServer({ maxQuestionsPerMinute: 1 }, async (url) => {
      await askAt(`${url}/ask`, { "X-Forwarded-For": "1.1.1.1" });
      assert.equal((await askAt(`${url}/ask`, { "X-Forwarded-For": "2.2.2.2" })).status, 429);
    });
  });
});

describe("rate limit behind a proxy", () => {
  const options = { maxQuestionsPerMinute: 1, clientIpHeader: "x-real-ip" };
  const from = async (url: string, headers: Record<string, string>) => (await askAt(`${url}/ask`, headers)).status;

  it("counts each address in the proxy's header separately", async () => {
    await withServer(options, async (url) => {
      assert.equal(await from(url, { "X-Real-IP": "1.1.1.1" }), 200);
      assert.equal(await from(url, { "X-Real-IP": "2.2.2.2" }), 200);
      assert.equal(await from(url, { "X-Real-IP": "1.1.1.1" }), 429);
    });
  });

  it("limits requests without the header by their connection", async () => {
    await withServer(options, async (url) => {
      assert.equal(await from(url, {}), 200);
      assert.equal(await from(url, {}), 429);
    });
  });

  it("ignores the header unless it is configured", async () => {
    await withServer({ maxQuestionsPerMinute: 1 }, async (url) => {
      assert.equal(await from(url, { "X-Real-IP": "1.1.1.1" }), 200);
      assert.equal(await from(url, { "X-Real-IP": "2.2.2.2" }), 429);
    });
  });
});

describe("daily limit", () => {
  it("counts everyone's questions together, but not those rejected by the limit per minute", async () => {
    const options = { maxQuestionsPerMinute: 1, maxQuestionsPerDay: 2, clientIpHeader: "x-real-ip" };
    await withServer(options, async (url) => {
      const from = (ip: string) => askAt(`${url}/ask`, { "X-Real-IP": ip });
      assert.equal((await from("1.1.1.1")).status, 200);
      assert.deepEqual(await (await from("1.1.1.1")).json(), { error: RATE_LIMIT_MESSAGE });
      assert.equal((await from("2.2.2.2")).status, 200);
      const res = await from("3.3.3.3");
      assert.equal(res.status, 429);
      assert.deepEqual(await res.json(), { error: DAILY_LIMIT_MESSAGE });
      assert.equal((await fetch(`${url}/policies`)).status, 200);
    });
  });
});

describe("CORS", () => {
  const allowed = "https://izinli.example";
  const allowedOrigin = (res: Response) => res.headers.get("access-control-allow-origin");
  const preflight = (url: string, origin: string) =>
    fetch(`${url}/ask`, {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
    });

  it("allows no web page by default, but still answers clients without an Origin", async () => {
    await withServer({}, async (url) => {
      assert.equal(allowedOrigin(await preflight(url, allowed)), null);
      const res = await askAt(`${url}/ask`);
      assert.equal(res.status, 200);
      assert.equal(allowedOrigin(res), null);
    });
  });

  it("allows only the listed origins", async () => {
    await withServer({ allowedOrigins: [allowed] }, async (url) => {
      assert.equal(allowedOrigin(await preflight(url, allowed)), allowed);
      assert.equal(allowedOrigin(await preflight(url, "https://baska.example")), null);
    });
  });

  it("lets an allowed page read a 429, and doesn't count preflights", async () => {
    await withServer({ allowedOrigins: [allowed], maxQuestionsPerMinute: 1 }, async (url) => {
      await preflight(url, allowed);
      assert.equal((await askAt(`${url}/ask`, { Origin: allowed })).status, 200);
      const res = await askAt(`${url}/ask`, { Origin: allowed });
      assert.equal(res.status, 429);
      assert.equal(allowedOrigin(res), allowed);
    });
  });
});
