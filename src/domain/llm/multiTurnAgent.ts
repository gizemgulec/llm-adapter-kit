// src/domain/llm/multiTurnAgent.ts
import type { LLMProvider } from "./types.js";
import { runToolLoop } from "./toolLoop.js";
import { insuranceTools, runTool } from "./tools.js";

// A multi-turn agent using the provider's native function calling (a demo, not wired into the server).
export class MultiTurnAgent {
  constructor(private readonly provider: LLMProvider) {}

  run(userGoal: string): Promise<string> {
    return runToolLoop(
      this.provider,
      {
        system:
          "Sen bir sigorta asistanısın. Kullanıcının hedefini çözmek için gerekirse araçları kullan. " +
          "Tüm bilgiler hazır olduğunda kullanıcıya doğrudan yanıt ver.",
        messages: [{ role: "user", content: userGoal }],
        tools: insuranceTools,
      },
      (call) => {
        const result = runTool(call.name, call.args);
        console.log("[Araç sonucu]:", result);
        return result;
      }
    );
  }
}
