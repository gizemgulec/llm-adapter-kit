import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));

// The layers each layer may import from. Dependencies point inward: nothing inside knows about Gemini,
// files or HTTP. index.ts, composition.ts and config.ts put the layers together, so they aren't listed.
const ALLOWED: Record<string, string[]> = {
  domain: ["domain"],
  application: ["application", "domain"],
  infrastructure: ["infrastructure", "application", "domain"],
  http: ["http", "application", "domain"],
};
// The inner layers also use no packages and no Node modules.
const WITHOUT_PACKAGES = ["domain", "application"];

function importsOf(layer: string): { file: string; target: string }[] {
  const files = readdirSync(join(SRC, layer), { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts"));
  return files.flatMap((name) => {
    const file = join(layer, name);
    const code = readFileSync(join(SRC, file), "utf8");
    return [...code.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)].map(([, target = ""]) => ({ file, target }));
  });
}

describe("architecture", () => {
  for (const [layer, allowed] of Object.entries(ALLOWED)) {
    it(`${layer} imports only from: ${allowed.join(", ")}`, () => {
      const imports = importsOf(layer);
      assert.ok(imports.length > 0);
      const wrong = imports.filter(({ file, target }) => {
        if (!target.startsWith(".")) return WITHOUT_PACKAGES.includes(layer);
        const [targetLayer = ""] = normalize(join(dirname(file), target)).split("/");
        return !allowed.includes(targetLayer);
      });
      assert.deepEqual(wrong, []);
    });
  }
});
