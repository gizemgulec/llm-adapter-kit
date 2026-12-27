// src/domain/llm/articleParts.ts
// Long articles are split for the search (chunking.ts), but shown to the model as one document each. With the
// parts as separate documents, the model often cited the wrong one: it explained the rule about alcohol, which
// is in the second part of article B.4, and cited the first, so the user didn't find the rule in the source.
import type { RetrievedDocument } from "./retriever.js";

const compareIds = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
const partNumber = (id: string) => Number(/\d+$/.exec(id)?.[0]);

// Joins the retrieved parts of each article under the article's id ("trafik-b-4"), in the order of the text.
// Parts that weren't retrieved are left out. The articles keep the order of their best-ranked part.
export function mergeParts(docs: RetrievedDocument[]): RetrievedDocument[] {
  const articles = new Map<string, RetrievedDocument[]>();
  for (const doc of docs) {
    const id = doc.articleId ?? doc.id;
    articles.set(id, [...(articles.get(id) ?? []), doc]);
  }
  return [...articles].flatMap(([id, found]) => {
    if (found[0]?.articleId === undefined) return found; // not an article, e.g. the user's policy
    const parts = found.sort((a, b) => compareIds(a.id, b.id));
    return {
      id,
      title: parts[0]?.title ?? "",
      content: joinContents(parts),
      score: Math.max(...parts.map((part) => part.score)),
      parts: parts.map((part) => part.id),
    };
  });
}

function joinContents(parts: RetrievedDocument[]): string {
  const lines: string[] = [];
  parts.forEach((part, i) => {
    const previous = parts[i - 1];
    const partLines = part.content.split("\n");
    if (previous && partNumber(part.id) !== partNumber(previous.id) + 1) {
      lines.push("(…)"); // a part in between wasn't retrieved
    } else if (previous && lines.includes(partLines[0] ?? "")) {
      partLines.shift(); // the list's introduction, repeated by chunking.ts
    }
    lines.push(...partLines);
  });
  return lines.join("\n");
}
