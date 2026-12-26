/// <reference types="node" />
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { displayAnswer } from "../src/utils/answerText";

describe("displayAnswer", () => {
  for (const [label, content, expected] of [
    ["one id", "Hayır [kasko-a-5-2].", "Hayır."],
    ["several ids in one tag", "Evet [trafik-b-4-1, trafik-b-4-2].", "Evet."],
    ["several tags", "Hayır [kasko-b-1-1], [trafik-b-1-1]. Farklı [kasko-a-6].", "Hayır. Farklı."],
    ["a \"Kaynak:\" prefix", "Evet [Kaynak: kasko-a-6].", "Evet."],
    ["extra text after the id", "Hayır [trafik-a-6-1, f].", "Hayır."],
  ] as const) {
    it(`hides ${label}`, () => assert.equal(displayAnswer(content, false), expected));
  }

  it("keeps bracketed text that isn't a citation", () => {
    assert.equal(displayAnswer("Bkz. [not] ve [1].", false), "Bkz. [not] ve [1].");
  });

  it("keeps a comma that belongs to the sentence", () => {
    assert.equal(displayAnswer("Kasko ödemez [kasko-a-5-2], trafik öder [trafik-a-3-1].", false), "Kasko ödemez, trafik öder.");
  });

  it("keeps line breaks between paragraphs", () => {
    assert.equal(displayAnswer("Hayır [kasko-a-6].\n\nÇünkü öyle.", false), "Hayır.\n\nÇünkü öyle.");
  });

  it("hides an unfinished tag only while streaming", () => {
    assert.equal(displayAnswer("Hayır [kasko-a", true), "Hayır");
    assert.equal(displayAnswer("Hayır [kasko-a", false), "Hayır [kasko-a");
  });
});
