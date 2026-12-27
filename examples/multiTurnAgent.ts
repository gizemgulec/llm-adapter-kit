import type { LLMProvider } from "../src/application/ports/llmProvider.js";
import { runToolLoop } from "../src/application/toolLoop.js";
import { insuranceTools, runTool } from "./tools.js";

// A multi-turn agent with native function calling: the model can use several tools, one after another,
// before it answers. PolicyAgent runs the same loop in the app, with tools that are safe for users.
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
