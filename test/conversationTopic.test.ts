import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { insuranceOfFollowUp } from "../src/domain/llm/conversationTopic.js";
import type { ChatTurn } from "../src/domain/llm/chatTurn.js";

const conversation = (...turns: string[]): ChatTurn[] =>
  turns.map((content, i) => ({ role: i % 2 === 0 ? "user" : "assistant", content }));

const kasko = ["Alkollü kaza yaparsam kasko öder mi?", "Hayır [kasko-a-5-2]."];
const trafik = ["Peki trafik sigortası?", "Karşı tarafın zararını öder [trafik-a-3-1]."];

describe("insuranceOfFollowUp", () => {
  it("is the insurance the latest cited answer is based on", () => {
    assert.equal(insuranceOfFollowUp("Parayı benden geri ister mi?", conversation(...kasko)), "kasko");
    assert.equal(insuranceOfFollowUp("Parayı benden geri ister mi?", conversation(...kasko, ...trafik)), "trafik");
  });

  it("looks further back when the latest answer cites nothing", () => {
    const history = conversation(...kasko, "Evcil hayvan sigortası var mı?", "Bu konuda bilgim yok.");
    assert.equal(insuranceOfFollowUp("Ya alkollüysem?", history), "kasko");
  });

  it("is unknown when an unanswered question may have changed the insurance", () => {
    const history = conversation(...kasko, "Peki trafik sigortası?", "Bu konuda bilgim yok.");
    assert.equal(insuranceOfFollowUp("Parayı benden geri ister mi?", history), undefined);
  });

  it("is unknown when the latest answer is based on both", () => {
    const history = conversation(...kasko, "İkisinde süre kaç gün?", "5 iş günü [kasko-b-1-1], 10 gün [trafik-b-1-1].");
    assert.equal(insuranceOfFollowUp("Geç kalırsam ne olur?", history), undefined);
  });

  it("reads the citations, not the text of the answer", () => {
    const history = conversation("Karşı taraf öder mi?", "Kasko-dışı bir konu [Kaynak: trafik-a-3-1].");
    assert.equal(insuranceOfFollowUp("Kaç günde?", history), "trafik");
  });

  it("is unknown without a conversation or a citation", () => {
    assert.equal(insuranceOfFollowUp("Kaç günde öder?", []), undefined);
    assert.equal(insuranceOfFollowUp("Kaç günde öder?", conversation("Merhaba", "Merhaba.")), undefined);
  });

  for (const question of [
    "Peki kasko?",
    "TRAFİK SİGORTASI?",
    "Zorunlu olan öder mi?",
    "Aradaki fark ne?",
    "Hangisi daha hızlı öder?",
    "Peki diğeri?",
    "Karşı tarafın aracındaki hasarı kim öder?",
  ]) {
    it(`doesn't limit "${question}"`, () => {
      assert.equal(insuranceOfFollowUp(question, conversation(...kasko)), undefined);
    });
  }
});
