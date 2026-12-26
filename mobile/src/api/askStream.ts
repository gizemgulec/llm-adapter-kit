// expo/fetch supports reading the response body as a stream; React Native's built-in fetch does not.
import { fetch } from "expo/fetch";
import type { ChatTurn, Source } from "../types";
import { BACKEND_URL } from "./backend";

// Give up if the server sends nothing for this long. The server's own limits (10s for embeddings,
// 30s for the model) end a request sooner, so this mostly catches an unreachable server.
// It restarts with every event, so a long answer that keeps streaming isn't cut off.
const RESPONSE_TIMEOUT_MS = 60_000;
const TIMEOUT_MESSAGE = "Sunucu zamanında cevap vermedi. Bağlantını kontrol edip tekrar dene.";

// One line of the backend's NDJSON stream.
type StreamEvent =
  | { type: "status"; text: string }
  | { type: "sources"; sources: Source[] }
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; error: string };

type Question = {
  question: string;
  history: ChatTurn[];
  // With a policy, the backend answers from that policy and the general terms.
  policyId?: string | undefined;
};

type AnswerHandlers = {
  onStatus: (text: string) => void;
  onText: (text: string) => void;
  onSources: (sources: Source[]) => void;
};

// Reads an NDJSON body line by line and calls onEvent for each parsed event.
async function readEvents(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: StreamEvent) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // A chunk can end mid-line; keep the incomplete last line for the next read.
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim()) onEvent(JSON.parse(line) as StreamEvent);
    }
  }
}

// Asks the backend and reports the answer as it arrives. Resolves once the answer is complete;
// otherwise it throws an error whose message can be shown to the user.
export async function askStream(
  { question, history, policyId }: Question,
  { onStatus, onText, onSources }: AnswerHandlers
): Promise<void> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const restartTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, RESPONSE_TIMEOUT_MS);
  };
  restartTimer();

  try {
    const res = await fetch(`${BACKEND_URL}/ask/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, history, policyId }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? `Sunucu hatası: ${res.status}`);
    }
    if (!res.body) {
      throw new Error("Sunucudan geçersiz yanıt alındı.");
    }

    let finished = false;
    await readEvents(res.body, (event) => {
      restartTimer();
      switch (event.type) {
        case "status":
          onStatus(event.text);
          break;
        case "sources":
          onSources(event.sources);
          break;
        case "delta":
          onText(event.text);
          break;
        case "done":
          finished = true;
          break;
        case "error":
          throw new Error(event.error);
      }
    });

    if (!finished) {
      throw new Error("Bağlantı yarıda kesildi, cevap eksik olabilir.");
    }
  } catch (err: unknown) {
    throw timedOut ? new Error(TIMEOUT_MESSAGE) : err;
  } finally {
    clearTimeout(timer);
  }
}
