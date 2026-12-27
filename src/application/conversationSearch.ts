import type { ChatTurn } from "../domain/chatTurn.js";
import { insuranceOfFollowUp } from "../domain/conversationTopic.js";
import type { RetrievedDocument } from "../domain/documents.js";
import type { Retriever } from "./retriever.js";

// How far back to look for the topic of a follow-up that finds nothing on its own.
const MAX_CONTEXT_QUESTIONS = 3;
// A follow-up that does find documents is also searched together with this many earlier questions. Two,
// not one: after "Alkollü kaza?" → "Peki trafik sigortası?", "Parayı benden geri ister mi?" needs both.
const JOINED_QUESTIONS = 2;
// How many documents of that second search are added. In testing, the right one was among the first 2.
const CONTEXT_DOCUMENTS = 3;

// Follow-up questions often leave out their topic, so they are searched twice: alone, and together
// with the last questions. After "Alkollü kaza yaparsam kasko öder mi?", "Peki trafik sigortası?"
// finds 8 general articles on its own; the one about alcohol ranks 30th alone and 2nd with context.
// The second search only adds documents and never replaces the question's own: with context alone,
// the previous topic's documents pushed out those of a question about something new. An unrelated
// document isn't shown, because only cited sources are (see citedSources). Rewriting the question
// with an LLM call was more accurate, but added ~13s per follow-up in testing.
// A follow-up that doesn't name an insurance is searched only in the one the conversation is about.
export async function findDocuments(
  retriever: Retriever,
  question: string,
  history: ChatTurn[]
): Promise<RetrievedDocument[]> {
  const earlierQuestions = history
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .slice(-MAX_CONTEXT_QUESTIONS);
  if (earlierQuestions.length === 0) return retriever.retrieve(question);

  const insurance = insuranceOfFollowUp(question, history);
  if (insurance) console.log(`[Takip sorusu]: yalnızca ${insurance} maddelerinde aranıyor`);
  const search = (text: string) =>
    retriever.retrieve(text, insurance ? { idPrefix: `${insurance}-` } : {});

  const [own, withContext] = await Promise.all([
    search(question),
    search([...earlierQuestions.slice(-JOINED_QUESTIONS), question].join("\n")),
  ]);
  if (own.length > 0) {
    const ownIds = new Set(own.map((doc) => doc.id));
    const added = withContext.slice(0, CONTEXT_DOCUMENTS).filter((doc) => !ownIds.has(doc.id));
    if (added.length > 0) console.log(`[Takip sorusu]: konuşmadan ${added.length} belge eklendi`);
    return [...own, ...added];
  }

  // The question alone finds nothing (e.g. "Nereden yapabilirim?"): use the most recent earlier
  // question that finds documents. Not just the last one: after "Kasko cam?" → "Evcil hayvan?"
  // (no documents), "Muafiyet var mı?" is about the cam question, two turns back.
  console.log("[Takip sorusu]: önceki sorularla birlikte aranıyor");
  if (earlierQuestions.length === 1) return withContext; // the same search
  const results = await Promise.all(
    earlierQuestions.reverse().map((earlier) => search(`${earlier}\n${question}`))
  );
  return results.find((found) => found.length > 0) ?? [];
}
