import type { UserQuestion } from "../src/domain/llm/insuranceAssistant.js";
import type { PolicyStore } from "../src/domain/llm/policyStore.js";
import type { ChatTurn } from "../src/domain/llm/chatTurn.js";

export const MAX_QUESTION_LENGTH = 1000;
// Only the most recent turns are sent to the model, to keep the prompt (and its cost) bounded.
export const MAX_HISTORY_MESSAGES = 10;
// Answers are longer than questions, so turns get a larger limit than MAX_QUESTION_LENGTH.
export const MAX_HISTORY_MESSAGE_LENGTH = 4000;

type ParsedRequest = UserQuestion | { error: string };

// Validates the request body: { question, history?, policyId? }.
export async function parseRequest(body: unknown, policies: PolicyStore): Promise<ParsedRequest> {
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
