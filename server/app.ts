// The Express app, separate from index.ts (which wires real providers and listens on a port),
// so the routes can be tested with fakes.
import cors from "cors";
import express from "express";
import { ProviderUnavailableError } from "../src/domain/llm/errors.js";
import type { InsuranceAssistant } from "../src/domain/llm/insuranceAssistant.js";
import type { PolicyStore } from "../src/domain/llm/policyStore.js";
import { citedSources } from "../src/domain/llm/citations.js";
import type { RetrievedDocument } from "../src/domain/llm/documents.js";
import { parseRequest } from "./parseRequest.js";
import { questionLimits, type QuestionLimitOptions } from "./questionLimits.js";

export const UNAVAILABLE_MESSAGE = "Şu anda cevap veremiyorum. Lütfen biraz sonra tekrar deneyin.";
const SERVER_ERROR_MESSAGE = "Sunucu hatası oluştu.";

export type AppServices = {
  assistant: Pick<InsuranceAssistant, "ask" | "askStream">;
  policies: PolicyStore;
};

export type AppOptions = QuestionLimitOptions & {
  // Web pages allowed to call the server from a browser. None by default: the mobile app isn't a
  // browser, so CORS doesn't apply to it.
  allowedOrigins?: string[];
};

// Shown in the app while the policy agent works.
const TOOL_STATUS: Record<string, string> = {
  getMyPolicy: "Poliçene bakılıyor…",
  searchTerms: "Genel şartlarda aranıyor…",
};

// What a client sees of a source; scores and parts are internal.
const toPublicSource = ({ id, title, content }: RetrievedDocument) => ({ id, title, content });

function errorResponse(err: unknown): { status: number; error: string } {
  return err instanceof ProviderUnavailableError
    ? { status: 503, error: UNAVAILABLE_MESSAGE }
    : { status: 500, error: SERVER_ERROR_MESSAGE };
}

export function createApp({ assistant, policies }: AppServices, { allowedOrigins = [], ...limits }: AppOptions = {}) {
  const app = express();

  // CORS comes first, so an allowed web page can also read a 429 response.
  app.use(cors({ origin: allowedOrigins }));
  // Covers /ask/stream too. It runs before the body is parsed, so rejected requests cost little.
  app.use("/ask", ...questionLimits(limits));
  app.use(express.json());

  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // The policies a question can be asked about.
  app.get("/policies", async (req, res) => {
    const list = await policies.list();
    res.json({ policies: list.map(({ id, title }) => ({ id, title })) });
  });

  app.post("/ask", async (req, res) => {
    try {
      const parsed = await parseRequest(req.body, policies);
      if ("error" in parsed) return res.status(400).json({ error: parsed.error });

      console.log("[Gelen soru]:", parsed.question);
      const { answer, sources } = await assistant.ask(parsed);
      console.log("[Dönen cevap]:", answer);
      res.json({ question: parsed.question, answer, sources: sources.map(toPublicSource) });
    } catch (err) {
      console.error("[Hata]:", err);
      const { status, error } = errorResponse(err);
      res.status(status).json({ error });
    }
  });

  // Same as /ask, but the answer arrives chunk by chunk.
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

    // Until the stream starts, an error is still a normal JSON response.
    const startStream = () => {
      if (res.headersSent) return;
      res.status(200);
      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.flushHeaders();
    };
    const send = (event: object) => {
      if (clientClosed) return;
      startStream();
      res.write(JSON.stringify(event) + "\n");
    };

    try {
      const parsed = await parseRequest(req.body, policies);
      if ("error" in parsed) return res.status(400).json({ error: parsed.error });

      console.log("[Gelen soru (stream)]:", parsed.question);
      const { answer, sources } = await assistant.askStream(parsed, (tool) => {
        const text = TOOL_STATUS[tool];
        if (text) send({ type: "status", text });
      });
      startStream();

      let fullAnswer = "";
      for await (const text of answer) {
        if (clientClosed) break; // stop generating if the app disconnected
        fullAnswer += text;
        send({ type: "delta", text });
      }
      console.log("[Dönen cevap (stream)]:", fullAnswer.trim());

      // Sent last: which documents the answer cites is only known once it's complete.
      send({ type: "sources", sources: citedSources(fullAnswer, sources).map(toPublicSource) });
      send({ type: "done" });
      res.end();
    } catch (err) {
      console.error("[Hata]:", err);
      const { status, error } = errorResponse(err);
      if (!res.headersSent) return res.status(status).json({ error });
      send({ type: "error", error: status === 503 ? error : "Cevap üretilirken hata oluştu." });
      res.end();
    }
  });

  return app;
}
