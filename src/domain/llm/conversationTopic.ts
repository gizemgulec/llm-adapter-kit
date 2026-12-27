// src/domain/llm/conversationTopic.ts
// Which insurance a follow-up is about when it doesn't say so. After a conversation about compulsory
// traffic insurance, "Sigorta parayı benden geri ister mi?" also finds kasko articles. The prompt tells
// the model to stay with the insurance of the conversation, but it often explained both, and got the kasko
// article wrong. So the other insurance's articles aren't searched at all.
import type { ChatTurn } from "./types.js";

export type Insurance = "kasko" | "trafik";

// Words that name an insurance or refer to both ("Hangisi daha hızlı öder?", "Aradaki fark ne?", "Peki diğeri?").
// Deliberately broad, e.g. "trafik kazası" counts too: a match only means that everything is searched.
// The other driver counts as well: after a question about kasko, "Karşı tarafın hasarını kim öder?" is answered by
// traffic insurance, and with kasko articles alone the answer was "Bu konuda bilgim yok".
const NAMES_INSURANCE = /kasko|traf[iı]k|zorunlu|karşı|karsi|üçüncü|kim öde|hangisi|ikisi|her iki|fark|karşılaştır|karsilastir|aynı|ayni|diğer|diger|öteki|öbür/;

const namesInsurance = (text: string) => NAMES_INSURANCE.test(text.toLocaleLowerCase("tr"));

// The insurance whose articles the latest cited answer is based on, or undefined when it isn't clear:
// then everything is searched. Reads the citations ("[trafik-b-4-2]") rather than the wording of the
// earlier questions: "Kaskom yok, bana çarptılar, kim öder?" names kasko but is answered by the other one.
export function insuranceOfFollowUp(question: string, history: ChatTurn[]): Insurance | undefined {
  if (namesInsurance(question)) return undefined;
  for (const turn of [...history].reverse()) {
    if (turn.role === "user") {
      // Its answer cited nothing (e.g. "Bu konuda bilgim yok"), but it may have changed the insurance.
      if (namesInsurance(turn.content)) return undefined;
      continue;
    }
    const citations = (turn.content.match(/\[[^\]]*\]/g) ?? []).join(" ");
    const kasko = /(?<![\w-])kasko-/.test(citations);
    const trafik = /(?<![\w-])trafik-/.test(citations);
    if (kasko && trafik) return undefined;
    if (kasko) return "kasko";
    if (trafik) return "trafik";
  }
  return undefined;
}
