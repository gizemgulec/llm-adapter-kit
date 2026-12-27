import type { LLMProvider } from "../src/application/ports/llmProvider.js";

// Prompt chaining: several small steps, each using the output of the step before.
export class ComplaintPipeline {
  constructor(private readonly provider: LLMProvider) {}

  async run(complaint: string): Promise<{ summary: string; urgency: string }> {
    // --- STEP 1: Summarize ---
    const summaryResult = await this.provider.complete({
      system: "Sana bir müşteri şikayeti verilecek. Destek ekibi için, üçüncü kişi ağzından en fazla 2 cümlede özetle. " +
        "Müşteriye cevap yazma ve şikayette olmayan bir şey ekleme.",
      messages: [{ role: "user", content: complaint }],
    });
    const summary = summaryResult.text.trim();

    // --- STEP 2: Determine urgency (using the output of Step 1) ---
    const urgencyResult = await this.provider.complete({
      system:
        "Sana bir şikayet özeti verilecek. Aciliyetini SADECE tek kelimeyle söyle: DÜŞÜK, ORTA veya YÜKSEK.",
      messages: [{ role: "user", content: summary }],
    });
    const urgency = urgencyResult.text.trim();

    return { summary, urgency };
  }
}
