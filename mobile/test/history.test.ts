/// <reference types="node" />
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_HISTORY_MESSAGES } from "../src/limits";
import type { ChatMessage } from "../src/types";
import { historyFrom } from "../src/utils/history";

const exchange = (n: number, status: ChatMessage["status"] = "done"): ChatMessage[] => [
  { id: 2 * n, role: "user", content: `soru ${n}` },
  { id: 2 * n + 1, role: "assistant", content: `cevap ${n} [kasko-a-6]`, status },
];
const contents = (messages: ChatMessage[]) => historyFrom(messages).map((turn) => turn.content);

describe("historyFrom", () => {
  it("returns completed exchanges with only role and content, keeping the citations", () => {
    assert.deepEqual(historyFrom(exchange(0)), [
      { role: "user", content: "soru 0" },
      { role: "assistant", content: "cevap 0 [kasko-a-6]" },
    ]);
  });

  for (const status of ["error", "streaming"] as const) {
    it(`leaves out an answer with status "${status}" and its question`, () => {
      assert.deepEqual(contents([...exchange(0), ...exchange(1, status), ...exchange(2)]), [
        "soru 0", "cevap 0 [kasko-a-6]", "soru 2", "cevap 2 [kasko-a-6]",
      ]);
    });
  }

  it(`keeps the last ${MAX_HISTORY_MESSAGES} messages`, () => {
    const history = contents(Array.from({ length: 7 }, (_, n) => exchange(n)).flat());
    assert.equal(history.length, MAX_HISTORY_MESSAGES);
    assert.equal(history[0], "soru 2");
  });
});
