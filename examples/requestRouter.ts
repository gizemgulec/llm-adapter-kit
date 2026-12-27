import type { LLMProvider } from "../src/application/ports/llmProvider.js";
import { ComplaintPipeline } from "./complaintPipeline.js";

export type RequestType = "complaint" | "question";

// Request routing: the model classifies the message, then the code sends it to the flow for that type.
// The app itself routes by simple rules instead (taskFor), which cost no extra model call.
export class RequestRouter {
  constructor(private readonly provider: LLMProvider) {}

  // --- STEP 1: Classify (is this a complaint or a question?) ---
  private async classify(message: string): Promise<RequestType> {
    const result = await this.provider.complete({
      system:
        "Sana bir müşteri mesajı verilecek. Bu bir şikayet mi yoksa bilgi sorusu mu? " +
        "SADECE tek kelimeyle cevap ver: SIKAYET veya SORU.",
      messages: [{ role: "user", content: message }],
    });

    const answer = result.text.trim().toLocaleUpperCase("tr").replaceAll("Ş", "S").replaceAll("İ", "I").replaceAll("Â", "A");
    return answer.includes("SIKAYET") ? "complaint" : "question";
  }

  // --- STEP 2: Route based on the type ---
  async route(message: string): Promise<{ type: RequestType; output: string }> {
    const type = await this.classify(message);

    if (type === "complaint") {
      const pipeline = new ComplaintPipeline(this.provider);
      const result = await pipeline.run(message);
      return {
        type,
        output: `Özet: ${result.summary}\nAciliyet: ${result.urgency}`,
      };
    } else {
      const result = await this.provider.complete({
        system: "Sen bir sigorta destek asistanısın. Soruyu kısa ve net yanıtla.",
        messages: [{ role: "user", content: message }],
      });
      return { type, output: result.text.trim() };
    }
  }
}
