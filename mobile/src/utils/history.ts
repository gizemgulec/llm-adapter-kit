import { MAX_HISTORY_MESSAGES } from "../limits";
import type { ChatMessage, ChatTurn } from "../types";

// The conversation sent with the next question: only exchanges whose answer completed,
// so a failed answer (and the question that caused it) doesn't confuse the model.
export function historyFrom(messages: ChatMessage[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (let i = 0; i + 1 < messages.length; i++) {
    const question = messages[i];
    const answer = messages[i + 1];
    if (question?.role === "user" && answer?.role === "assistant" && answer.status === "done") {
      turns.push({ role: "user", content: question.content }, { role: "assistant", content: answer.content });
    }
  }
  return turns.slice(-MAX_HISTORY_MESSAGES);
}
