/// <reference types="node" />
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupSources } from "../src/utils/groupSources";

const source = (id: string, title: string) => ({ id, title, content: id, score: 0.8 });
const ids = (...sources: ReturnType<typeof source>[]) =>
  groupSources(sources).map((group) => [group.title, group.parts.map((part) => part.id)]);

describe("groupSources", () => {
  it("puts parts of the same article under one title, in the order of the text", () => {
    assert.deepEqual(ids(source("trafik-b-4-10", "B.4"), source("trafik-b-4-2", "B.4"), source("trafik-b-4-1", "B.4")), [
      ["B.4", ["trafik-b-4-1", "trafik-b-4-2", "trafik-b-4-10"]],
    ]);
  });

  it("keeps different articles apart, in the order they arrive", () => {
    assert.deepEqual(ids(source("trafik-b-4-1", "B.4"), source("kasko-a-6", "A.6"), source("trafik-b-4-2", "B.4")), [
      ["B.4", ["trafik-b-4-1", "trafik-b-4-2"]],
      ["A.6", ["kasko-a-6"]],
    ]);
  });

  it("returns nothing for no sources", () => assert.deepEqual(groupSources([]), []));
});
