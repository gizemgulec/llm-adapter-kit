// server/routes.ts
// The Express app, separate from index.ts (which wires real providers and listens on a port),
// so the routes can be tested with a fake pipeline.
import express, { type Request } from "express";
import cors from "cors";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { citedSources } from "../src/domain/llm/citations.js";
import { type RagPipeline } from "../src/domain/llm/ragPipeline.js";
import type { PolicyAgent } from "../src/domain/llm/policyAgent.js";
import type { Policy } from "../src/domain/llm/policy.js";
import type { PolicyStore } from "../src/domain/llm/policyStore.js";
import type { ChatTurn } from "../src/domain/llm/chatTurn.js";
import { ProviderUnavailableError } from "../src/domain/llm/errors.js";

export const MAX_QUESTION_LENGTH = 1000;
// Only the most recent turns are sent to the model, to keep the prompt (and its cost) bounded.
export const MAX_HISTORY_MESSAGES = 10;
// Answers are longer than questions, so turns get a larger limit than MAX_QUESTION_LENGTH.
export const MAX_HISTORY_MESSAGE_LENGTH = 4000;
export const UNAVAILABLE_MESSAGE = "Şu anda cevap veremiyorum. Lütfen biraz sonra tekrar deneyin.";

// Questions one IP address may ask per minute, counted over /ask and /ask/stream together.
// Every question spends Gemini quota, which all users share.
export const MAX_QUESTIONS_PER_MINUTE = 10;
export const RATE_LIMIT_MESSAGE = "Çok fazla soru sordunuz. Lütfen bir dakika bekleyip tekrar deneyin.";
// Questions everyone together may ask per day. The limit per address doesn't stop someone with many addresses,
// or one who asks slowly all day, from spending the whole Gemini quota.
export const MAX_QUESTIONS_PER_DAY = 200;
export const DAILY_LIMIT_MESSAGE = "Bugünlük soru sınırına ulaşıldı. Lütfen yarın tekrar deneyin.";

export type AppOptions = {
  // Web pages allowed to call the server from a browser. None by default: the mobile app isn't a
  // browser, so CORS doesn't apply to it.
  allowedOrigins?: string[];
  maxQuestionsPerMinute?: number;
  maxQuestionsPerDay?: number;
  // The header in which the hosting provider's proxy passes on the user's address, e.g. "x-real-ip". Behind a
  // proxy, all users would otherwise share one limit. Set it only when that proxy overwrites the header:
  // anywhere else, a client could write a new address into it for every question.
  clientIpHeader?: string | undefined;
};

// The parts of the domain layer the routes use.
export type AppServices = {
  // Answers questions about the general terms.
  rag: Pick<RagPipeline, "ask" | "askStream">;
  // Answers questions that come with a policy.
  policyAgent: Pick<PolicyAgent, "ask">;
  policies: PolicyStore;
};

// Shown in the app while the policy agent works.
const TOOL_STATUS: Record<string, string> = {
  getMyPolicy: "Poliçene bakılıyor…",
  searchTerms: "Genel şartlarda aranıyor…",
};

type ParsedRequest = { question: string; history: ChatTurn[]; policy?: Policy } | { error: string };

// Validates the request body: { question, history?, policyId? }.
async function parseRequest(body: unknown, policies: PolicyStore): Promise<ParsedRequest> {
  const parsedQuestion = parseQuestion((body as { question?: unknown } | undefined)?.question);
  if ("error" in parsedQuestion) return parsedQuestion;

  const parsedHistory = parseHistory((body as { history?: unknown } | undefined)?.history);
  if ("error" in parsedHistory) return parsedHistory;

  const request = { question: parsedQuestion.question, history: parsedHistory.history };
  const policyId = (body as { policyId?: unknown } | undefined)?.policyId;
  if (policyId === undefined) return request;
  const policy = typeof policyId === "string" ? await policies.get(policyId) : undefined;
  return policy ? { ...request, policy } : { error: "Poliçe bulunamadı." };
}

// History comes from the client: [{ role: "user" | "assistant", content }], oldest first.
function parseHistory(value: unknown): { history: ChatTurn[] } | { error: string } {
  if (value === undefined) return { history: [] };
  if (!Array.isArray(value)) return { error: "history bir dizi olmalı." };

  const history: ChatTurn[] = [];
  for (const item of value as unknown[]) {
    const { role, content } = (item ?? {}) as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") {
      return { error: "history öğeleri { role: 'user' | 'assistant', content: string } olmalı." };
    }
    if (content.length > MAX_HISTORY_MESSAGE_LENGTH) {
      return { error: `history mesajları en fazla ${MAX_HISTORY_MESSAGE_LENGTH} karakter olabilir.` };
    }
    // Skip empty turns (e.g. an answer that failed before any text arrived): providers reject them.
    if (content.trim()) history.push({ role, content });
  }

  // Keep the most recent turns, starting on a user turn so the conversation reads in order.
  const recent = history.slice(-MAX_HISTORY_MESSAGES);
  const firstUser = recent.findIndex((turn) => turn.role === "user");
  return { history: firstUser === -1 ? [] : recent.slice(firstUser) };
}

function parseQuestion(question: unknown): { question: string } | { error: string } {
  if (typeof question !== "string") {
    return { error: "question alanı gerekli (string)." };
  }
  const normalizedQuestion = question.trim();
  if (!normalizedQuestion) {
    return { error: "Soru boş olamaz." };
  }
  if (normalizedQuestion.length > MAX_QUESTION_LENGTH) {
    return { error: `Soru en fazla ${MAX_QUESTION_LENGTH} karakter olabilir.` };
  }
  return { question: normalizedQuestion };
}

export function createApp(
  { rag, policyAgent, policies }: AppServices,
  {
    allowedOrigins = [],
    maxQuestionsPerMinute = MAX_QUESTIONS_PER_MINUTE,
    maxQuestionsPerDay = MAX_QUESTIONS_PER_DAY,
    clientIpHeader,
  }: AppOptions = {}
) {
  const clientAddress = (req: Request) =>
    ipKeyGenerator((clientIpHeader && req.get(clientIpHeader)) || (req.ip ?? "unknown"));
  const app = express();

  // --- Middleware ---
  // CORS comes first, so an allowed web page can also read a 429 response.
  app.use(cors({ origin: allowedOrigins }));
  // Covers /ask/stream too. It runs before the body is parsed, so rejected requests cost little.
  // The counts are kept in memory: they reset on restart and aren't shared between instances.
  app.use(
    "/ask",
    rateLimit({
      windowMs: 60_000,
      limit: maxQuestionsPerMinute,
      keyGenerator: clientAddress,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: RATE_LIMIT_MESSAGE },
    }),
    // Second, so questions already rejected above don't use up everyone's daily limit.
    rateLimit({
      windowMs: 24 * 60 * 60_000,
      limit: maxQuestionsPerDay,
      keyGenerator: () => "everyone",
      standardHeaders: false,
      legacyHeaders: false,
      message: { error: DAILY_LIMIT_MESSAGE },
    })
  );
  app.use(express.json());  // Automatically parse incoming JSON requests

  // --- Health check (is the server running?) ---
  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // --- The policies a question can be asked about ---
  app.get("/policies", async (req, res) => {
    const list = await policies.list();
    res.json({ policies: list.map(({ id, title }) => ({ id, title })) });
  });

  // --- Main endpoint: accept a question and return the answer ---
  // With a policyId, the policy agent answers; otherwise the RAG pipeline does.
  app.post("/ask", async (req, res) => {
    try {
      const parsed = await parseRequest(req.body, policies);
      if ("error" in parsed) {
        return res.status(400).json({ error: parsed.error });
      }

      console.log("[Gelen soru]:", parsed.question);
      const result = parsed.policy
        ? await policyAgent.ask(parsed.question, parsed.policy, parsed.history)
        : await rag.ask(parsed.question, parsed.history);
      console.log("[Dönen cevap]:", result.answer);

      res.json({ question: parsed.question, ...result });
    } catch (err) {
      console.error("[Hata]:", err);
      if (err instanceof ProviderUnavailableError) {
        res.status(503).json({ error: UNAVAILABLE_MESSAGE });
      } else {
        res.status(500).json({ error: "Sunucu hatası oluştu." });
      }
    }
  });

  // --- Streaming endpoint: same as /ask, but the answer arrives chunk by chunk ---
  // Response is NDJSON (one JSON object per line):
  //   {"type":"status","text":"..."}       only with a policyId: what the agent is doing
  //   {"type":"delta","text":"..."}        zero or more answer chunks (one with a policyId)
  //   {"type":"sources","sources":[...]}   once, after the answer: the documents it cites
  //   {"type":"done"}                      the answer is complete
  //   {"type":"error","error":"..."}       the stream failed after it started
  app.post("/ask/stream", async (req, res) => {
    let clientClosed = false;
    res.on("close", () => {
      clientClosed = true;
    });

    const send = (event: object) => res.write(JSON.stringify(event) + "\n");
    const startStream = () => {
      if (res.headersSent) return;
      res.status(200);
      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.flushHeaders();
    };

    try {
      const parsed = await parseRequest(req.body, policies);
      if ("error" in parsed) {
        return res.status(400).json({ error: parsed.error });
      }

      console.log("[Gelen soru (stream)]:", parsed.question);
      if (parsed.policy) {
        const { answer, sources } = await policyAgent.ask(parsed.question, parsed.policy, parsed.history, (tool) => {
          const text = TOOL_STATUS[tool];
          if (!text || clientClosed) return;
          startStream();
          send({ type: "status", text });
        });
        console.log("[Dönen cevap (stream)]:", answer);
        if (!clientClosed) {
          startStream();
          // The agent's answer is complete by now: tool calls can't be streamed.
          send({ type: "delta", text: answer });
          send({ type: "sources", sources });
          send({ type: "done" });
        }
        return res.end();
      }

      const { answer, sources } = await rag.askStream(parsed.question, parsed.history);
      startStream();

      let fullAnswer = "";
      for await (const text of answer) {
        if (clientClosed) break; // stop generating if the app disconnected
        fullAnswer += text;
        send({ type: "delta", text });
      }

      console.log("[Dönen cevap (stream)]:", fullAnswer.trim());
      if (!clientClosed) {
        // Sent last: which documents the answer cites is only known once it's complete.
        send({ type: "sources", sources: citedSources(fullAnswer, sources) });
        send({ type: "done" });
      }
      res.end();
    } catch (err) {
      console.error("[Hata]:", err);
      const unavailable = err instanceof ProviderUnavailableError;
      if (res.headersSent) {
        // The stream has started: report the error as an event
        send({ type: "error", error: unavailable ? UNAVAILABLE_MESSAGE : "Cevap üretilirken hata oluştu." });
        res.end();
      } else if (unavailable) {
        // Failed before streaming (e.g. during retrieval): a normal JSON error
        res.status(503).json({ error: UNAVAILABLE_MESSAGE });
      } else {
        res.status(500).json({ error: "Sunucu hatası oluştu." });
      }
    }
  });

  return app;
}
