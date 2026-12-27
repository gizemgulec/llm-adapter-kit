import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { answerFormatFor, asksForFact, correctLabel, keepFirstLabel, verdictOf } from "../src/domain/llm/answerFormat.js";

describe("asksForFact", () => {
  for (const question of [
    "Kasko hasarını kaç gün içinde bildirmeliyim?",
    "Aracımı satarsam kaskom ne olur?",
    "Muafiyetim ne kadar?",
    "Kaskoda muafiyet nedir?",
    "Hasarımı kim öder?",
  ]) {
    it(`is true for ${question}`, () => assert.equal(asksForFact(question), true));
  }

  for (const question of [
    "Alkollü kaza yaparsam kasko öder mi?",
    "Dolu yagdi, kasko karsilar mi",
    "Primimi taksitle ödeyebilir miyim?",
    "Süreyi kaçırdım mı, ne yapmalıyım?", // also asks yes or no
    "Peki trafik sigortası?", // only the conversation tells
    "Ya alkollüysem?",
  ]) {
    it(`is false for ${question}`, () => assert.equal(asksForFact(question), false));
  }

  it("takes the kind of a follow-up from the latest question that shows it", () => {
    const user = (content: string) => ({ role: "user" as const, content });
    assert.equal(asksForFact("Peki kasko?", [user("Trafik sigortası kaç günde öder?")]), true);
    assert.equal(asksForFact("Peki kasko?", [user("Kaç günde öder?"), user("Seli karşılar mı?")]), false);
    assert.equal(asksForFact("Peki kasko?", [{ role: "assistant", content: "Ne kadar?" }]), false);
  });

  it("doesn't mistake parts of other words for a question", () => {
    assert.equal(asksForFact("Primim nedir?"), true); // "mi" inside "Primim"
    assert.equal(asksForFact("Neden sonra"), true);
    assert.equal(asksForFact("Nefes darlığı"), false); // "ne" inside "Nefes"
  });
});

describe("answerFormatFor", () => {
  it("offers only the information label for a question about a fact", () => {
    assert.doesNotMatch(answerFormatFor("Muafiyetim ne kadar?"), /OLUMLU|OLUMSUZ|DİKKAT/);
    assert.match(answerFormatFor("Kasko öder mi?"), /OLUMLU.*OLUMSUZ.*DİKKAT/s);
  });
});

describe("correctLabel", () => {
  for (const headline of ["Manevi tazminat karşılanmaz", "Kasko ödemez.", "Teminat dışındadır [a-1]", "Ödenmemektedir"]) {
    it(`relabels "OLUMLU: ${headline}"`, () => {
      assert.equal(correctLabel(`Çünkü.\nOLUMLU: ${headline}`), `Çünkü.\nOLUMSUZ: ${headline}`);
    });
  }

  for (const answer of ["Hurda araçlar kapsanmaz.\nOLUMLU: Değer kaybı ödenir", "DİKKAT: Ek sözleşmesiz karşılanmaz", "Ödemez."]) {
    it(`keeps ${JSON.stringify(answer)}`, () => assert.equal(correctLabel(answer), answer));
  }
});

describe("keepFirstLabel", () => {
  const keep = (text: string, labelled?: boolean) => keepFirstLabel(text, labelled).text;

  it("removes a second label with its headline", () => {
    const answer = "Dahil değil [a-1].\n\nDİKKAT: Ek sözleşme gerekir";
    assert.equal(keep(`${answer}\n\nOLUMLU: Teminata alınabilir`), answer);
    assert.equal(keep(`${answer} OLUMLU: Teminata alınabilir`), answer);
  });

  it("corrects the first label even when a second follows", () => {
    assert.equal(keep("x\nOLUMLU: Karşılanmaz\nDİKKAT: y"), "x\nOLUMSUZ: Karşılanmaz");
  });

  it("keeps the text of a second label that is too long for a headline", () => {
    const long = "Uzun bir açıklama. ".repeat(6).trim();
    assert.equal(keep(`OLUMSUZ: Ödemez\nOLUMSUZ: ${long}`), `OLUMSUZ: Ödemez\n${long}`);
  });

  it("removes a label when an earlier piece had one", () => {
    assert.deepEqual(keepFirstLabel("\nBİLGİ: x", true), { text: "", labelled: true });
  });

  for (const answer of ["Hayır [a-1].\nOLUMSUZ: Ödemez", "Bu konuda bilgim yok.", "BİLGİ: On gün\nÇünkü öyle [a-1]."]) {
    it(`keeps ${JSON.stringify(answer)}`, () => assert.equal(keep(answer), answer));
  }
});

describe("verdictOf", () => {
  it("reads the label of an answer", () => {
    assert.equal(verdictOf("Çünkü.\nDİKKAT: Ek sözleşme gerekir"), "DİKKAT");
    assert.equal(verdictOf("Bu konuda bilgim yok."), undefined);
  });
});
