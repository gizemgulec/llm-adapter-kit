/// <reference types="node" />
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { displayAnswer, parseAnswer } from "../src/utils/answerText";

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

describe("parseAnswer", () => {
  for (const [label, verdict] of [["OLUMLU", "yes"], ["OLUMSUZ", "no"], ["DİKKAT", "caution"], ["BİLGİ", "info"]] as const) {
    it(`splits off a ${label} headline`, () => {
      assert.deepEqual(parseAnswer(`Açıklama [kasko-a-6].\n${label}: Kısa cevap.`, false), {
        verdict,
        headline: "Kısa cevap",
        body: "Açıklama.",
      });
    });
  }

  for (const [where, content] of [
    ["first", "OLUMSUZ: Ödemez [kasko-a-5-2].\nTeminat dışıdır [kasko-a-5-2]."],
    ["first, with the explanation on the same line", "OLUMSUZ: Ödemez [kasko-a-5-2]. Teminat dışıdır [kasko-a-5-2]."],
    ["last, on the same line", "Teminat dışıdır [kasko-a-5-2]. OLUMSUZ: Ödemez"],
    ["last, with a misspelled label", "Teminat dışıdır [kasko-a-5-2].\nOLLUMSUZ: Ödemez"],
  ] as const) {
    it(`finds a headline that comes ${where}`, () => {
      assert.deepEqual(parseAnswer(content, false), { verdict: "no", headline: "Ödemez", body: "Teminat dışıdır." });
    });
  }

  it("shows the explanation while the headline hasn't arrived yet", () => {
    assert.deepEqual(parseAnswer("Karşılanır [kasko-a-6]. Ayrıca [kas", true), { headline: "", body: "Karşılanır. Ayrıca" });
  });

  it("shows a headline that is too long as text", () => {
    const text = "Kasko hasarını öğrendiğin tarihten itibaren en geç beş iş günü içinde sigortacına bildirmelisin";
    assert.deepEqual(parseAnswer(`BİLGİ: ${text}.`, false), { headline: "", body: text });
  });

  for (const text of ["Bu konuda bilgim yok.", "Olumlu: değil", "Açıklama.\nOLUMLU:"]) {
    it(`leaves ${JSON.stringify(text)} as it is`, () => {
      assert.deepEqual(parseAnswer(text, false), { headline: "", body: text });
    });
  }
});
