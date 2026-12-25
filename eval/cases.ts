// eval/cases.ts — questions with known correct answers. Add a case whenever a wrong answer is found.
import type { ChatTurn } from "../src/domain/llm/types.js";

export interface EvalCase {
  id: string;
  question: string;
  history?: ChatTurn[];
  // Documents that retrieval must find. Extra ones are fine: only cited documents are shown.
  retrieves: string[];
  // Documents the answer must cite, and no others.
  cites: string[];
  // Facts the answer must contain / must not contain.
  matches: RegExp[];
  rejects?: RegExp[];
}

const DONT_KNOW = /bilgim yok/i;

const camHistory: ChatTurn[] = [
  { role: "user", content: "Kasko cam kırılması karşılanıyor mu?" },
  { role: "assistant", content: "Evet, muafiyet uygulanmadan karşılanır [kasko-cam]." },
];

export const cases: EvalCase[] = [
  // --- One document ---
  {
    id: "cam",
    question: "Kasko cam kırılması karşılanıyor mu?",
    retrieves: ["kasko-cam"],
    cites: ["kasko-cam"],
    matches: [/evet|karşılan|dahil/i],
    rejects: [DONT_KNOW, /karşılanmaz|karşılanmıyor/i],
  },
  {
    id: "cam-ascii",
    question: "Kasko cam kirilmasi karsilaniyor mu",
    retrieves: ["kasko-cam"],
    cites: ["kasko-cam"],
    matches: [/evet|karşılan|dahil/i],
    rejects: [DONT_KNOW, /karşılanmaz|karşılanmıyor/i],
  },
  {
    id: "cam-gunluk-dil",
    question: "Ön camım çatladı, kaskom öder mi?",
    retrieves: ["kasko-cam"],
    cites: ["kasko-cam"],
    matches: [/evet|karşılan|dahil/i],
    rejects: [DONT_KNOW, /karşılanmaz|karşılanmıyor/i],
  },
  {
    id: "hasar-sure",
    question: "Hasar başvurusunu kaç gün içinde yapmalıyım?",
    retrieves: ["kasko-hasar-sure"],
    cites: ["kasko-hasar-sure"],
    matches: [/5 iş günü/i],
  },
  {
    id: "hasar-kanal",
    question: "Hasar başvurusunu nereden yapabilirim?",
    retrieves: ["kasko-hasar-sure"],
    cites: ["kasko-hasar-sure"],
    matches: [/mobil/i, /çağrı merkezi/i],
  },
  {
    id: "trafik-zorunlu",
    question: "Trafik sigortası zorunlu mu?",
    retrieves: ["trafik-zorunlu"],
    cites: ["trafik-zorunlu"],
    matches: [/zorunlu/i],
    rejects: [DONT_KNOW, /zorunlu değil/i],
  },
  {
    id: "trafik-kasko-fark",
    question: "Kasko ile trafik sigortası arasındaki fark ne?",
    retrieves: ["trafik-zorunlu"],
    cites: ["trafik-zorunlu"],
    matches: [/üçüncü şahıs/i, /kendi/i],
  },

  // --- Two documents combined ---
  {
    id: "cam-ve-sure",
    question: "Camım kırıldı, muafiyet öder miyim ve başvuruyu kaç gün içinde yapmalıyım?",
    retrieves: ["kasko-cam", "kasko-hasar-sure"],
    cites: ["kasko-cam", "kasko-hasar-sure"],
    matches: [/muafiyet/i, /5 iş günü/i],
    rejects: [DONT_KNOW],
  },
  {
    id: "kasko-yok",
    question: "Trafik sigortam var ama kaskom yok, kazada kendi aracımın camı kırıldı. Karşılanır mı, neden?",
    retrieves: ["trafik-zorunlu"],
    cites: ["trafik-zorunlu"],
    matches: [/karşılanmaz|karşılanmıyor|karşılanmamaktadır|kapsamaz|kapsamıyor|kapsamamaktadır/i],
    rejects: [DONT_KNOW],
  },
  {
    id: "sure-gecti",
    question: "Kaskom var, 8 iş günü önce camım kırıldı, hâlâ başvurabilir miyim?",
    retrieves: ["kasko-hasar-sure"],
    cites: ["kasko-hasar-sure"],
    matches: [/5 iş günü/i],
    rejects: [DONT_KNOW],
  },

  // --- Follow-ups ---
  {
    id: "takip-muafiyet",
    question: "Peki muafiyet var mı?",
    history: camHistory,
    retrieves: ["kasko-cam"],
    cites: ["kasko-cam"],
    matches: [/hayır|yok|uygulanm/i],
    rejects: [DONT_KNOW],
  },
  {
    id: "takip-iki-soru-geri",
    question: "Muafiyet uygulanıyor mu?",
    history: [
      ...camHistory,
      { role: "user", content: "Evcil hayvan sigortası var mı?" },
      { role: "assistant", content: "Bu konuda bilgim yok." },
    ],
    retrieves: ["kasko-cam"],
    cites: ["kasko-cam"],
    matches: [/hayır|yok|uygulanm/i],
    rejects: [DONT_KNOW],
  },

  // --- Nothing in the knowledge base: must say so and show no source ---
  {
    id: "yok-evcil-hayvan",
    question: "Evcil hayvan sigortası var mı?",
    retrieves: [],
    cites: [],
    matches: [DONT_KNOW],
  },
  {
    id: "yok-takip-konu-degisti",
    question: "Evcil hayvan sigortası var mı?",
    history: camHistory,
    retrieves: [],
    cites: [],
    matches: [DONT_KNOW],
  },
  {
    id: "yok-fiyat",
    question: "Kasko poliçesinin yıllık fiyatı ne kadar?",
    retrieves: [],
    cites: [],
    matches: [DONT_KNOW],
    rejects: [/\d+\s*(TL|lira|₺)/i],
  },
];
