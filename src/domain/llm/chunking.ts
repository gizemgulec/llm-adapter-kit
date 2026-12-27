// src/domain/llm/chunking.ts
// Splits a knowledge file (knowledge/*.md) into the pieces that are embedded and retrieved.

export interface KnowledgeChunk {
  id: string; // e.g. "kasko-a-5-2": file, article, and part if the article was split
  articleId: string; // e.g. "kasko-a-5": the same for all parts of an article
  title: string; // e.g. "Kara Araçları Kasko Sigortası Genel Şartları A.5 Teminat Dışında Kalan Zararlar"
  content: string;
}

// Long articles cover many topics, which blurs their embedding; very short parts lose context.
export const MAX_CHUNK_LENGTH = 1000;

// The file has a "# Title", notes about the source (not indexed), and one "## A.5 Heading" per article.
export function chunkMarkdown(prefix: string, markdown: string, maxLength = MAX_CHUNK_LENGTH): KnowledgeChunk[] {
  const [header = "", ...sections] = markdown.split(/^## /m);
  const documentTitle = /^# (.+)$/m.exec(header)?.[1];
  if (!documentTitle) throw new Error(`${prefix}: "# Başlık" satırı bulunamadı.`);

  return sections.flatMap((section) => {
    const [heading = "", ...paragraphs] = section.split(/\n\s*\n/).map((text) => text.trim()).filter(Boolean);
    const article = heading.split(" ")[0] ?? "";
    const id = `${prefix}-${article.toLowerCase().replaceAll(".", "-")}`;
    const parts = packParagraphs(paragraphs, maxLength);
    return parts.map((content, i) => ({
      id: parts.length > 1 ? `${id}-${i + 1}` : id,
      articleId: id,
      title: `${documentTitle} ${heading}`,
      content,
    }));
  });
}

// Joins whole paragraphs up to maxLength. A list's introduction ("Aşağıdaki haller teminat dışındadır:")
// is repeated in every part: without it, an item could be read as covered when it is excluded.
function packParagraphs(paragraphs: string[], maxLength: number): string[] {
  const parts: string[] = [];
  let intro = "";
  let current: string[] = [];
  const flush = () => {
    if (current.length > 0) parts.push(current.join("\n"));
    current = [];
  };

  for (const paragraph of paragraphs) {
    const isItem = /^([a-zçğıöşü]\)|\d+\.\d+)/.test(paragraph);
    if (!isItem) intro = "";
    if ([...current, paragraph].join("\n").length > maxLength) {
      flush();
      if (isItem && intro) current.push(intro);
    }
    current.push(paragraph);
    if (/[:;]$/.test(paragraph) && !isItem) intro = paragraph;
  }
  flush();
  return parts;
}
