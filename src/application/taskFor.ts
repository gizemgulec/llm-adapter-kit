import type { TaskType } from "./ports/llmProvider.js";

// Chooses the model by the question itself, so it costs no extra LLM call. Comparisons, several
// questions at once and long descriptions of a situation go to the model that thinks longer.
// The number of documents found says nothing here: most questions find several related articles.
export function taskFor(question: string): TaskType {
  const compares = /\b(fark|karşılaştır|karsilastir|hangisi|aynı mı|ayni mi)/i.test(question);
  const severalQuestions = (question.match(/\?/g)?.length ?? 0) > 1;
  return compares || severalQuestions || question.length > 120 ? "reasoning" : "cheap";
}
