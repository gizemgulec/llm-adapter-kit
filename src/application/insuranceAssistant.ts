import type { ChatTurn } from "../domain/chatTurn.js";
import type { Answer, RetrievedDocument } from "../domain/documents.js";
import type { Policy } from "../domain/policy.js";
import { once } from "./once.js";
import type { PolicyAgent } from "./policyAgent.js";
import type { RagPipeline } from "./ragPipeline.js";

export interface UserQuestion {
  question: string;
  history?: ChatTurn[] | undefined; // the earlier turns, oldest first
  policy?: Policy | undefined;
}

// The entry point for a question: with a policy, the policy agent answers; otherwise the RAG pipeline does.
export class InsuranceAssistant {
  constructor(
    private readonly rag: Pick<RagPipeline, "ask" | "askStream">,
    private readonly policyAgent: Pick<PolicyAgent, "ask">
  ) {}

  ask({ question, history = [], policy }: UserQuestion): Promise<Answer> {
    return policy ? this.policyAgent.ask(question, policy, history) : this.rag.ask(question, history);
  }

  // `sources` can contain documents the answer doesn't cite: pass them through citedSources() at the end.
  // `onTool` is called with the name of each tool the policy agent uses.
  async askStream(
    { question, history = [], policy }: UserQuestion,
    onTool?: (name: string) => void
  ): Promise<{ answer: AsyncIterable<string>; sources: RetrievedDocument[] }> {
    if (!policy) return this.rag.askStream(question, history);
    // Arrives in one piece: tool calls can't be streamed.
    const { answer, sources } = await this.policyAgent.ask(question, policy, history, onTool);
    return { answer: once(answer), sources };
  }
}
