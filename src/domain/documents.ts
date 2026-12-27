// A piece of a general-terms article, as it is embedded and searched.
export interface KnowledgeChunk {
  id: string; // e.g. "kasko-a-5-2": file, article, and part if the article was split
  articleId: string; // e.g. "kasko-a-5": the same for all parts of an article
  title: string; // e.g. "Kara Araçları Kasko Sigortası Genel Şartları A.5 Teminat Dışında Kalan Zararlar"
  content: string;
}

export type EmbeddedChunk = KnowledgeChunk & { vector: number[] };

// A document found for a question, which the answer can cite by its id.
export interface RetrievedDocument {
  id: string;
  title: string;
  content: string;
  score: number;
  articleId?: string; // set on search results: the article this is (a part of)
  parts?: string[]; // set by mergeParts: the ids of the parts this document was joined from
}

// An answer with the documents it is based on.
export type Answer = { answer: string; sources: RetrievedDocument[] };
