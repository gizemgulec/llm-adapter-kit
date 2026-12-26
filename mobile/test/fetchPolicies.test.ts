/// <reference types="node" />
import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

type FakeFetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;
let fakeFetch: FakeFetch;

// As in askStream.test.ts: replace expo/fetch, which needs a device, before loading the module.
const expoFetch = require.resolve("expo/fetch");
require.cache[expoFetch] = {
  id: expoFetch,
  filename: expoFetch,
  loaded: true,
  exports: { fetch: (...args: Parameters<FakeFetch>) => fakeFetch(...args) },
} as unknown as NodeJS.Module;
process.env.EXPO_PUBLIC_BACKEND_URL = "http://sunucu:3000/";
const { fetchPolicies } = require("../src/api/fetchPolicies") as typeof import("../src/api/fetchPolicies");

afterEach(() => mock.timers.reset());

describe("fetchPolicies", () => {
  it("returns the backend's policies", async () => {
    const policies = [{ id: "police-ornek-kasko", title: "Örnek kasko poliçesi" }];
    let requested = "";
    fakeFetch = async (url) => {
      requested = url;
      return Response.json({ policies });
    };
    assert.deepEqual(await fetchPolicies(), policies);
    assert.equal(requested, "http://sunucu:3000/policies");
  });

  it("throws on an error response", async () => {
    fakeFetch = async () => new Response("Not found", { status: 404 });
    await assert.rejects(fetchPolicies(), { message: "Sunucu hatası: 404" });
  });

  it("gives up after 10 seconds", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    fakeFetch = (_url, init) =>
      new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
    const rejected = assert.rejects(fetchPolicies(), { message: "aborted" });
    mock.timers.tick(10_000);
    await rejected;
  });
});
