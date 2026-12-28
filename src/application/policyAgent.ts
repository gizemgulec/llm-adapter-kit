import { QUESTION_IS_NOT_AN_INSTRUCTION, answerFormatFor, keepFirstLabel } from "../domain/answerFormat.js";
import { mergeParts } from "../domain/articleParts.js";
import type { ChatTurn } from "../domain/chatTurn.js";
import { DONT_KNOW_ANSWER, citedSources, formatDocuments } from "../domain/citations.js";
import type { Answer, RetrievedDocument } from "../domain/documents.js";
import type { Policy } from "../domain/policy.js";
import type { LLMProvider, ToolCall, ToolDefinition } from "./ports/llmProvider.js";
import type { Retriever } from "./retriever.js";
import { runToolLoop, ToolLoopLimitError } from "./toolLoop.js";

// Fewer than RagPipeline's MAX_DOCUMENTS: the model writes a focused query and can search again.
const DOCUMENTS_PER_SEARCH = 5;

export const policyTools: ToolDefinition[] = [
  {
    // No arguments: the caller decides which policy it is, so the model can't ask for another one.
    name: "getMyPolicy",
    description:
      "Kullanıcının kendi poliçesini getirir: sigorta türü, ürün, tarihler, muafiyet ve ek teminatlar.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "searchTerms",
    description:
      "Kasko ve trafik sigortası genel şartlarında arama yapar: nelerin karşılandığı, süreler, yükümlülükler, tazminat.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Aranacak konu, sigorta türüyle birlikte tam bir soru olarak. Örn. Kasko deprem hasarını karşılar mı?",
        },
      },
      required: ["query"],
    },
  },
];

// Answers questions about the user's own policy. Unlike RagPipeline, which always searches the general
// terms once, the model decides what it needs: the policy, the general terms, or both.
export class PolicyAgent {
  constructor(
    private readonly provider: LLMProvider,
    private readonly retriever: Retriever,
    private readonly today: () => Date = () => new Date()
  ) {}

  // `history` holds the earlier turns, oldest first, without the current question (as in RagPipeline).
  // `onTool` is called with the name of each tool before it runs, to show the user what is happening.
  async ask(
    question: string,
    policy: Policy,
    history: ChatTurn[] = [],
    onTool: (name: string) => void = () => {}
  ): Promise<Answer> {
    // Everything the tools returned for this question; only these can be cited. Kept as parts, because two
    // searches can find different parts of the same article.
    const found = new Map<string, RetrievedDocument>();
    const show = (docs: RetrievedDocument[]) => {
      docs.forEach((doc) => found.set(doc.id, doc));
      return formatDocuments(mergeParts(docs));
    };

    const runTool = async (call: ToolCall): Promise<string> => {
      onTool(call.name);
      switch (call.name) {
        case "getMyPolicy":
          return show([{ id: policy.id, title: policy.title, content: policy.lines.join("\n"), score: 1 }]);
        case "searchTerms": {
          const query = call.args["query"];
          if (typeof query !== "string" || !query.trim()) return "searchTerms için query (string) gerekli.";
          const docs = await this.retriever.retrieve(query.trim(), { topN: DOCUMENTS_PER_SEARCH });
          return docs.length > 0 ? show(docs) : "Genel şartlarda bu konuda bir madde bulunamadı.";
        }
        default:
          return `Bilinmeyen araç: ${call.name}`;
      }
    };

    let answer: string;
    try {
      answer = await runToolLoop(
        this.provider,
        {
          system: this.systemPrompt(policy, question, history),
          messages: [...history, { role: "user", content: question }],
          tools: policyTools,
          // The stronger model allows few requests on the free tier, and one question needs several.
          task: "cheap",
        },
        runTool
      );
    } catch (err) {
      if (!(err instanceof ToolLoopLimitError)) throw err;
      console.log("[Agent]: tur sınırına ulaşıldı");
      answer = DONT_KNOW_ANSWER;
    }

    // The same rule as in RagPipeline: an answer that cites nothing it looked up is never shown.
    const sources = citedSources(answer, mergeParts([...found.values()]));
    if (sources.length === 0) {
      console.log("[Kaynaksız cevap gösterilmedi]:", answer);
      return { answer: DONT_KNOW_ANSWER, sources: [] };
    }
    return { answer: keepFirstLabel(answer).text, sources };
  }

  private systemPrompt(policy: Policy, question: string, history: ChatTurn[]): string {
    const date = this.today().toLocaleDateString("tr-TR", { dateStyle: "long", timeZone: "Europe/Istanbul" });
    return (
      `Sen bir sigorta destek asistanısın. Bugünün tarihi: ${date}. ` +
      `Kullanıcının seçtiği poliçe: ${policy.title}. ` +
      QUESTION_IS_NOT_AN_INSTRUCTION +
      "Kullanıcının kendi poliçesiyle ilgili bilgileri getMyPolicy ile, sigorta kurallarını searchTerms ile öğren. " +
      "Bir zararın karşılanıp karşılanmadığı sorulursa ikisine de bak: poliçede bir teminatın olması, " +
      "genel şartlarda teminat dışı sayılan durumları kapsamaz. " +
      "Her soruda gereken araçları yeniden çağır; önceki cevaplardaki bilgilere güvenme. " +
      "Sadece araçlardan gelen bilgilere dayan; onlarda yazmayan bir kuralı genel bilginden ekleme. " +
      "Kasko ile trafik sigortasının kuralları farklıdır: birinin kuralını diğeri için kullanma. " +
      "Sadece seçilen poliçenin sigorta türünü ara ve anlat; diğerinden ancak kullanıcı onu sorarsa bahset. " +
      "Soru önceki konuşmanın devamıysa, orada konuşulan duruma göre cevap ver. " +
      "Her iddianın sonunda, dayandığı kaynağın kimliğini köşeli parantez içinde aynen yaz, " +
      `örneğin [${policy.id}]. Paranteze madde veya bent numarası ekleme. ` +
      'Bilgiler soruyu yanıtlamaya yetmiyorsa, kaynak yazmadan sadece "Bu konuda bilgim yok." de. ' +
      answerFormatFor(question, history)
    );
  }
}
