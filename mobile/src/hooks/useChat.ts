import { useRef, useState } from "react";
import { askStream } from "../api/askStream";
import { BACKEND_URL } from "../api/backend";
import { MAX_QUESTION_LENGTH } from "../limits";
import type { ChatMessage } from "../types";
import { historyFrom } from "../utils/history";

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
  // The policy the questions are about, or undefined for the general terms.
  const [policyId, setPolicyId] = useState<string>();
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
      await askStream({ question: normalizedQuestion, history, policyId }, {
        onStatus: (progress) => updateMessage(answerId, (message) => ({ ...message, progress })),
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

  // Starts a new conversation, so answers about one policy don't end up in questions about another.
  const selectPolicy = (id: string | undefined) => {
    if (id === policyId) return;
    setPolicyId(id);
    newChat();
  };

  return { messages, policyId, selectPolicy, question, setQuestion, loading, inputError, ask, newChat };
}
