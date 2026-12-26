import { useRef, useState } from "react";
import { askStream, BACKEND_URL } from "../api/askStream";
import { MAX_HISTORY_MESSAGES, MAX_QUESTION_LENGTH } from "../limits";
import type { ChatMessage, ChatTurn } from "../types";

// The conversation sent with the next question: only exchanges whose answer completed,
// so a failed answer (and the question that caused it) doesn't confuse the model.
function historyFrom(messages: ChatMessage[]): ChatTurn[] {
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

// Why the question can't be sent, or "" if it can.
function problemWith(question: string): string {
  if (!question) return "Lütfen bir soru yazın.";
  if (question.length > MAX_QUESTION_LENGTH) return `Soru en fazla ${MAX_QUESTION_LENGTH} karakter olabilir.`;
  if (!BACKEND_URL) {
    return "Sunucu adresi ayarlanmamış. mobile/.env.local dosyasına EXPO_PUBLIC_BACKEND_URL ekleyin.";
  }
  return "";
}

// The state of the conversation, including the question being typed.
export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [inputError, setInputError] = useState("");
  const nextId = useRef(0);

  const updateMessage = (id: number, update: (message: ChatMessage) => ChatMessage) =>
    setMessages((previous) => previous.map((message) => (message.id === id ? update(message) : message)));

  const ask = async () => {
    const normalizedQuestion = question.trim();
    const problem = problemWith(normalizedQuestion);
    setInputError(problem);
    if (problem) return;

    const history = historyFrom(messages);
    const questionId = nextId.current;
    const answerId = questionId + 1;
    nextId.current += 2;
    setMessages((previous) => [
      ...previous,
      { id: questionId, role: "user", content: normalizedQuestion },
      { id: answerId, role: "assistant", content: "", status: "streaming" },
    ]);
    setQuestion("");
    setLoading(true);

    try {
      await askStream(normalizedQuestion, history, {
        onText: (text) => updateMessage(answerId, (message) => ({ ...message, content: message.content + text })),
        onSources: (sources) => updateMessage(answerId, (message) => ({ ...message, sources })),
      });
      updateMessage(answerId, (message) => ({ ...message, status: "done" }));
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Bir hata oluştu.";
      // Keep any partial answer visible, followed by the error.
      updateMessage(answerId, (message) => ({
        ...message,
        status: "error",
        content: message.content ? `${message.content}\n\n${errorMessage}` : errorMessage,
      }));
    } finally {
      setLoading(false);
    }
  };

  const newChat = () => {
    setMessages([]);
    setInputError("");
  };

  return { messages, question, setQuestion, loading, inputError, ask, newChat };
}
