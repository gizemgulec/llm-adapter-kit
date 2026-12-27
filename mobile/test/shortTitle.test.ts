/// <reference types="node" />
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shortTitle } from "../src/utils/shortTitle";

describe("shortTitle", () => {
  for (const [title, expected] of [
    ["Kara Araçları Kasko Sigortası Genel Şartları A.6 Muafiyetler", "Kasko Genel Şartları, A.6 Muafiyetler"],
    ["Karayolları Motorlu Araçlar Zorunlu Mali Sorumluluk (Trafik) Sigortası Genel Şartları C.8 Zamanaşımı", "Trafik Sigortası Genel Şartları, C.8 Zamanaşımı"],
    ["Örnek kasko poliçesi", "Örnek kasko poliçesi"],
  ] as const) {
    it(`shows ${JSON.stringify(expected)}`, () => assert.equal(shortTitle(title), expected));
  }
});
