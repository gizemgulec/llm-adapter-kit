import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ProviderTimeoutError, StreamInterruptedError } from "../src/domain/llm/errors.js";
import { DONT_KNOW_ANSWER, citedSources } from "../src/domain/llm/citations.js";
import { onlyGrounded } from "../src/domain/llm/groundedAnswer.js";
import { RagPipeline } from "../src/domain/llm/ragPipeline.js";
import type { RetrieveOptions, Retriever } from "../src/domain/llm/retriever.js";
import type { RetrievedDocument } from "../src/domain/llm/documents.js";
import { collect, httpError, scriptedProvider, silenceLogs, streamingProvider } from "./helpers.js";

silenceLogs();

const doc: RetrievedDocument = { id: "kasko-cam", title: "kasko-cam başlığı", content: "Cam kırılması teminatı dahildir.", score: 0.9 };

function retrieverReturning(docs: RetrievedDocument[]): Retriever {
  return { retrieve: async () => docs } as unknown as Retriever;
}

const promptOf = (provider: ReturnType<typeof scriptedProvider>) => {
  const message = provider.inputs[0]?.messages[0];
  return message && "content" in message ? message.content : "";
};

describe("RagPipeline", () => {
  it("puts the retrieved documents and the question in the prompt", async () => {
    const provider = scriptedProvider("llm", [{ text: "Evet [kasko-cam]", model: "m" }]);
    await new RagPipeline(provider, retrieverReturning([doc])).ask("Cam kırıldı?");

    const prompt = promptOf(provider);
    assert.match(prompt, /\[Kaynak: kasko-cam\] kasko-cam başlığı\nCam kırılması teminatı dahildir\./);
    assert.match(prompt, /SORU: Cam kırıldı\?/);
    assert.ok(provider.inputs[0]?.system, "a system prompt is set");
  });

  it("answers that it doesn't know, without calling the model, when no document was found", async () => {
    const provider = scriptedProvider("llm", [{ text: "Uydurma", model: "m" }]);
    const rag = new RagPipeline(provider, retrieverReturning([]));
    assert.deepEqual(await rag.ask("Evcil hayvan?"), { answer: DONT_KNOW_ANSWER, sources: [] });
    assert.deepEqual(await collect((await rag.askStream("Evcil hayvan?")).answer), [DONT_KNOW_ANSWER]);
    assert.equal(provider.inputs.length, 0);
  });

  describe("uncited answers", () => {
    const longer: RetrievedDocument = { id: "kasko-cam-2", title: "x", content: "x", score: 0.8 };
    const streamed = async (chunks: string[], docs = [doc]) =>
      collect((await new RagPipeline(streamingProvider("llm", chunks), retrieverReturning(docs)).askStream("?")).answer);

    it("are replaced, in ask and in askStream", async () => {
      const provider = scriptedProvider("llm", [{ text: "Genel şartlara göre evet.", model: "m" }]);
      const result = await new RagPipeline(provider, retrieverReturning([doc])).ask("?");
      assert.deepEqual(result, { answer: DONT_KNOW_ANSWER, sources: [] });
      assert.deepEqual(await streamed(["Genel şartlara ", "göre evet."]), [DONT_KNOW_ANSWER]);
    });

    it("don't delay the explanation, only the last line, whose label may need correcting", async () => {
      const chunks = ["Ödenmez [kasko-cam].", " Hiç.", "\nOLUM", "LU: Kasko", " ödemez"];
      assert.deepEqual(await collect(onlyGrounded(streamOf(chunks), [doc])), [
        "Ödenmez [kasko-cam].",
        " Hiç.",
        "\nOLUMSUZ: Kasko ödemez",
      ]);
    });

    it("keep only the first label, however the answer is split into chunks", async () => {
      const answer = "Dahil değil [kasko-cam].\n\nOLUMLU: Karşılanmaz\n\nDİKKAT: Ek sözleşme gerekir";
      for (const size of [1, 7, 30, answer.length]) {
        const chunks = answer.match(new RegExp(`[^]{1,${size}}`, "g")) ?? [];
        const text = (await collect(onlyGrounded(streamOf(chunks), [doc]))).join("");
        assert.equal(text.trim(), "Dahil değil [kasko-cam].\n\nOLUMSUZ: Karşılanmaz", `${size} karakterlik parçalar`);
      }
    });

    it("include answers that cite a document that wasn't retrieved", async () => {
      assert.deepEqual(await streamed(["Evet [kasko-uydurma]."]), [DONT_KNOW_ANSWER]);
      // "kasko-cam" arrives as the start of an id that wasn't retrieved
      assert.deepEqual(await streamed(["Evet [kasko-cam", "-9]."]), [DONT_KNOW_ANSWER]);
    });

    it("are held back until the first citation, then the rest is streamed", async () => {
      assert.deepEqual(await streamed(["Evet ", "[kasko-cam", "-2].", " Ayrıca", " bu."], [longer]), ["Evet [kasko-cam-2].", " Ayrıca", " bu."]);
    });

    it("close the provider stream when the caller stops early", async () => {
      const provider = streamingProvider("llm", ["Evet [kasko-cam].", " a", " b"]);
      const { answer } = await new RagPipeline(provider, retrieverReturning([doc])).askStream("?");
      for await (const _ of answer) break;
      assert.ok(provider.closed());
    });
  });

  describe("an answer that is cut off", () => {
    const cutOff = new StreamInterruptedError(new Error("Incomplete JSON segment at the end"));
    // Each call streams the next script entry; an Error ends the stream at that point.
    function askWith(...answers: (string | Error)[][]) {
      let calls = 0;
      const provider = {
        ...streamingProvider("llm", []),
        async *stream() {
          for (const part of answers[calls++] ?? []) {
            if (part instanceof Error) throw part;
            yield part;
          }
        },
      };
      const received: string[] = [];
      const run = async () => {
        const { answer } = await new RagPipeline(provider, retrieverReturning([doc])).askStream("?");
        for await (const text of answer) received.push(text);
      };
      return { run, received, calls: () => calls };
    }

    it("is started over when the user hasn't seen any of it", async () => {
      const { run, received, calls } = askWith(["Hayır, ", cutOff], ["Evet [kasko-cam]."]);
      await run();
      assert.deepEqual(received, ["Evet [kasko-cam]."]);
      assert.equal(calls(), 2);
    });

    it("fails when part of it was already shown, instead of repeating the text", async () => {
      const { run, received, calls } = askWith(["Evet [kasko-cam].", cutOff], ["Evet [kasko-cam]."]);
      await assert.rejects(run(), cutOff);
      assert.deepEqual(received, ["Evet [kasko-cam]."]);
      assert.equal(calls(), 1);
    });

    it("is started over only once", async () => {
      const { run, calls } = askWith(["a", cutOff], ["b", cutOff], ["Evet [kasko-cam]."]);
      await assert.rejects(run(), cutOff);
      assert.equal(calls(), 2);
    });

    for (const [label, error] of [
      ["a timeout", new ProviderTimeoutError(1)],
      ["a permanent error", httpError(400)],
    ] as const) {
      it(`isn't started over after ${label}`, async () => {
        const { run, calls } = askWith(["a", error], ["Evet [kasko-cam]."]);
        await assert.rejects(run(), error);
        assert.equal(calls(), 1);
      });
    }
  });

  describe("cited sources", () => {
    const trafik: RetrievedDocument = { id: "trafik-zorunlu", title: "trafik-zorunlu başlığı", content: "Trafik sigortası zorunludur.", score: 0.8 };

    it("returns only the retrieved documents the answer cites", async () => {
      const provider = scriptedProvider("llm", [{ text: "Evet [kasko-cam]", model: "m" }]);
      const result = await new RagPipeline(provider, retrieverReturning([doc, trafik])).ask("Cam?");
      assert.deepEqual(result.sources, [doc]);
    });

    it("returns no sources when the answer cites nothing", async () => {
      const provider = scriptedProvider("llm", [{ text: "Bu konuda bilgim yok.", model: "m" }]);
      const result = await new RagPipeline(provider, retrieverReturning([doc])).ask("Evcil hayvan?");
      assert.deepEqual(result.sources, []);
    });

    for (const [label, answer] of [
      ["[id]", "Evet [kasko-cam]. Zorunlu [trafik-zorunlu]."],
      ["[id, id]", "Evet [kasko-cam, trafik-zorunlu]."],
      ["[Kaynak: id]", "Evet [Kaynak: kasko-cam] ve [Kaynak: trafik-zorunlu]."],
    ] as const) {
      it(`recognizes citations written as ${label}`, () => {
        assert.deepEqual(citedSources(answer, [doc, trafik]), [doc, trafik]);
      });
    }

    it("matches whole ids only", () => {
      const longer: RetrievedDocument = { id: "kasko-cam-2", title: "kasko-cam-2 başlığı", content: "x", score: 0.8 };
      assert.deepEqual(citedSources("Bkz. [kasko-cam-2]", [doc, longer]), [longer]);
    });
  });

  it("returns the trimmed answer with its sources", async () => {
    const provider = scriptedProvider("llm", [{ text: "  Evet [kasko-cam]\n", model: "m" }]);
    const result = await new RagPipeline(provider, retrieverReturning([doc])).ask("Cam kırıldı?");
    assert.deepEqual(result, { answer: "Evet [kasko-cam]", sources: [doc] });
  });

  describe("with conversation history", () => {
    const history = [
      { role: "user" as const, content: "Kasko cam kırılmasını karşılar mı?" },
      { role: "assistant" as const, content: "Evet [kasko-cam]." },
    ];

    // Finds the cam document only when the query mentions "cam"; records every query.
    function topicRetriever() {
      const queries: string[] = [];
      const retriever = {
        retrieve: async (query: string) => {
          queries.push(query);
          return query.includes("cam") ? [doc] : [];
        },
      } as unknown as Retriever;
      return { retriever, queries };
    }

    it("sends the earlier turns to the model before the current question", async () => {
      const provider = scriptedProvider("llm", [{ text: "Hayır", model: "m" }]);
      await new RagPipeline(provider, retrieverReturning([doc])).ask("Muafiyet var mı?", history);

      const messages = provider.inputs[0]?.messages ?? [];
      assert.equal(messages.length, 3);
      assert.deepEqual(messages.slice(0, 2), history);
      const current = messages[2];
      assert.equal(current?.role, "user");
      assert.match(current && "content" in current ? current.content : "", /SORU: Muafiyet var mı\?/);
    });

    it("searches again with the previous question when a follow-up finds nothing on its own", async () => {
      const { retriever, queries } = topicRetriever();
      const provider = scriptedProvider("llm", [{ text: "Hayır [kasko-cam]", model: "m" }]);
      const result = await new RagPipeline(provider, retriever).ask("Muafiyet var mı?", history);

      assert.deepEqual(queries, ["Muafiyet var mı?", "Kasko cam kırılmasını karşılar mı?\nMuafiyet var mı?"]);
      assert.deepEqual(result.sources, [doc]);
    });

    describe("when the question finds documents on its own", () => {
      const docs = (...ids: string[]) => ids.map((id) => ({ ...doc, id }));
      // Returns `own` for the question alone and `withContext` for any search that includes earlier questions.
      function twoSearches(own: RetrievedDocument[], withContext: RetrievedDocument[]) {
        const queries: string[] = [];
        const retriever = {
          retrieve: async (query: string) => {
            queries.push(query);
            return query.includes("\n") ? withContext : own;
          },
        } as unknown as Retriever;
        return { retriever, queries };
      }
      const sourceIds = async (retriever: Retriever, turns = history) => {
        const { sources } = await new RagPipeline(streamingProvider("llm", ["ok"]), retriever).askStream("Peki trafik?", turns);
        return sources.map((source) => source.id);
      };

      it("adds the first 3 documents found with the conversation, without duplicates", async () => {
        const { retriever } = twoSearches(docs("t-1", "t-2"), docs("k-1", "t-2", "k-2", "k-3"));
        assert.deepEqual(await sourceIds(retriever), ["t-1", "t-2", "k-1", "k-2"]);
      });

      it("keeps the question's own documents when the conversation finds none", async () => {
        const { retriever } = twoSearches(docs("t-1"), []);
        assert.deepEqual(await sourceIds(retriever), ["t-1"]);
      });

      it("searches with the last 2 questions", async () => {
        const { retriever, queries } = twoSearches(docs("t-1"), []);
        const conversation = ["A?", "B?", "C?"].flatMap((content) => [
          { role: "user" as const, content },
          { role: "assistant" as const, content: "..." },
        ]);
        await sourceIds(retriever, conversation);
        assert.deepEqual(queries, ["Peki trafik?", "B?\nC?\nPeki trafik?"]);
      });
    });

    it("uses an earlier question when the last one doesn't help (cam → evcil hayvan → muafiyet)", async () => {
      const { retriever } = topicRetriever();
      const provider = scriptedProvider("llm", [{ text: "Hayır [kasko-cam]", model: "m" }]);
      const conversation = [
        ...history,
        { role: "user" as const, content: "Evcil hayvan sigortası var mı?" },
        { role: "assistant" as const, content: "Bu konuda bilgim yok." },
      ];
      const result = await new RagPipeline(provider, retriever).ask("Muafiyet var mı?", conversation);
      assert.deepEqual(result.sources, [doc]);
    });

    it("prefers the newest earlier question that finds documents", async () => {
      const trafik: RetrievedDocument = { id: "trafik-zorunlu", title: "trafik-zorunlu başlığı", content: "Zorunlu.", score: 0.8 };
      const retriever = {
        retrieve: async (query: string) => {
          if (query.startsWith("Trafik?\n")) return [trafik];
          if (query.startsWith("Cam?\n")) return [doc];
          return [];
        },
      } as unknown as Retriever;
      const provider = scriptedProvider("llm", [{ text: "[trafik-zorunlu]", model: "m" }]);
      const conversation = [
        { role: "user" as const, content: "Cam?" },
        { role: "assistant" as const, content: "Evet." },
        { role: "user" as const, content: "Trafik?" },
        { role: "assistant" as const, content: "Zorunlu." },
      ];
      const result = await new RagPipeline(provider, retriever).ask("Peki muafiyet?", conversation);
      assert.deepEqual(result.sources, [trafik]);
    });

    it("looks back at most 3 questions", async () => {
      const { retriever, queries } = topicRetriever();
      const provider = scriptedProvider("llm", [{ text: "Bilmiyorum", model: "m" }]);
      const conversation = ["Cam?", "A?", "B?", "C?"].flatMap((content) => [
        { role: "user" as const, content },
        { role: "assistant" as const, content: "..." },
      ]);
      await new RagPipeline(provider, retriever).ask("Muafiyet?", conversation);
      // "Cam?" is 4 questions back, so it's not used
      assert.deepEqual(queries.slice(2).sort(), ["A?\nMuafiyet?", "B?\nMuafiyet?", "C?\nMuafiyet?"]);
      assert.ok(!queries.some((query) => query.includes("Cam?")));
    });

    it("searches every time only in the insurance of the conversation, unless the question names one", async () => {
      const prefixesFor = async (question: string, found: RetrievedDocument[]) => {
        const prefixes: (string | undefined)[] = [];
        const retriever = {
          retrieve: async (_query: string, options: RetrieveOptions = {}) => {
            prefixes.push(options.idPrefix);
            return found;
          },
        } as unknown as Retriever;
        const twoQuestions = [...history, ...history];
        await new RagPipeline(streamingProvider("llm", ["ok"]), retriever).askStream(question, twoQuestions);
        return prefixes;
      };
      assert.deepEqual(await prefixesFor("Muafiyet var mı?", [doc]), ["kasko-", "kasko-"]);
      assert.deepEqual(await prefixesFor("Muafiyet var mı?", []), ["kasko-", "kasko-", "kasko-", "kasko-"]);
      assert.deepEqual(await prefixesFor("Peki trafik sigortası?", [doc]), [undefined, undefined]);
    });

    it("searches only once when there is no history", async () => {
      const { retriever, queries } = topicRetriever();
      const provider = scriptedProvider("llm", [{ text: "Bilmiyorum", model: "m" }]);
      await new RagPipeline(provider, retriever).ask("Muafiyet var mı?");
      assert.deepEqual(queries, ["Muafiyet var mı?"]);
    });

    it("askStream uses the history too", async () => {
      const { retriever } = topicRetriever();
      const provider = streamingProvider("llm", ["ok"]);
      const { sources } = await new RagPipeline(provider, retriever).askStream("Muafiyet var mı?", history);
      assert.deepEqual(sources, [doc]);
    });
  });

  it("gives the model the parts of an article as one document, cited by the article's id", async () => {
    const part = (n: number, content: string) => ({ ...doc, id: `kasko-a-5-${n}`, articleId: "kasko-a-5", content });
    const provider = scriptedProvider("llm", [{ text: "Hayır [kasko-a-5].", model: "m" }]);
    const retriever = retrieverReturning([part(2, "Alkol."), part(1, "Savaş.")]);
    const { sources } = await new RagPipeline(provider, retriever).ask("Alkol?");
    assert.match(promptOf(provider), /\[Kaynak: kasko-a-5\] .*\nSavaş\.\nAlkol\./);
    assert.doesNotMatch(promptOf(provider), /kasko-a-5-\d/);
    assert.deepEqual(sources.map((source) => source.id), ["kasko-a-5"]);
  });

  it("askStream returns the sources and streams the answer", async () => {
    const provider = streamingProvider("llm", ["Evet [kasko-cam].", " Dahil."]);
    const { sources, answer } = await new RagPipeline(provider, retrieverReturning([doc])).askStream("Cam kırıldı?");
    assert.deepEqual(sources, [doc]);
    assert.deepEqual(await collect(answer), ["Evet [kasko-cam].", " Dahil."]);
  });
});

async function* streamOf(chunks: string[]): AsyncIterable<string> {
  yield* chunks;
}
