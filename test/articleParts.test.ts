import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mergeParts } from "../src/domain/llm/articleParts.js";
import { readChunks } from "../src/domain/llm/knowledgeBase.js";
import type { RetrievedDocument } from "../src/domain/llm/retriever.js";

const INTRO = "Rücu nedenleri:";
const part = (n: number, content: string, score = 0.7): RetrievedDocument => ({
  id: `trafik-b-4-${n}`, articleId: "trafik-b-4", title: "B.4", content, score,
});
const single: RetrievedDocument = { id: "trafik-c-8", articleId: "trafik-c-8", title: "C.8", content: "İki yıl.", score: 0.8 };

describe("mergeParts", () => {
  it("joins the parts of an article in the order of the text, with the list's introduction once", () => {
    const [merged, ...rest] = mergeParts([part(2, `${INTRO}\nc) Alkol`, 0.75), part(1, `Giriş.\n${INTRO}\na) Kasıt`)]);
    assert.deepEqual(rest, []);
    assert.deepEqual(merged, {
      id: "trafik-b-4",
      title: "B.4",
      content: `Giriş.\n${INTRO}\na) Kasıt\nc) Alkol`,
      score: 0.75,
      parts: ["trafik-b-4-1", "trafik-b-4-2"],
    });
  });

  it("marks a part that wasn't retrieved, and repeats the introduction after it", () => {
    const [merged] = mergeParts([part(1, `${INTRO}\na) Kasıt`), part(3, `${INTRO}\ne) Çalınma`)]);
    assert.equal(merged?.content, `${INTRO}\na) Kasıt\n(…)\n${INTRO}\ne) Çalınma`);
  });

  it("orders parts by number and keeps articles in the order of their best part", () => {
    const merged = mergeParts([part(10, "on"), single, part(2, "iki")]);
    assert.deepEqual(merged.map((doc) => doc.id), ["trafik-b-4", "trafik-c-8"]);
    assert.equal(merged[0]?.content, "iki\n(…)\non");
  });

  it("leaves documents that aren't part of an article as they are", () => {
    const policy: RetrievedDocument = { id: "police-ornek-kasko", title: "Poliçe", content: "x", score: 1 };
    assert.deepEqual(mergeParts([policy]), [policy]);
  });

  it("gives every article in knowledge/ an id of its own", () => {
    const titles = new Map<string, string>();
    for (const chunk of readChunks()) {
      assert.equal(titles.get(chunk.articleId) ?? chunk.title, chunk.title, chunk.articleId);
      titles.set(chunk.articleId, chunk.title);
    }
  });
});
