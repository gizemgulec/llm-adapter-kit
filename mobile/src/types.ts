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
  // What the backend is doing, shown until the answer starts (only when a policy is selected).
  progress?: string;
};

// The policies themselves stay on the server.
export type PolicySummary = { id: string; title: string };

export type ChatTurn = { role: "user" | "assistant"; content: string };
