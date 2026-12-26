export type Source = {
  id: string;
  title: string;
  content: string;
  score: number;
};

export type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  // Assistant messages only
  sources?: Source[];
  status?: "streaming" | "done" | "error";
};

export type ChatTurn = { role: "user" | "assistant"; content: string };
