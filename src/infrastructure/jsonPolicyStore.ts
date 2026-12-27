import { readFileSync } from "node:fs";
import type { PolicyStore } from "../application/ports/policyStore.js";
import type { Policy } from "../domain/policy.js";

// Made-up policies for trying out questions about "my policy". There is no login and no real policy
// data, so they contain nothing about a person. The product names and additional coverages follow
// the general terms in knowledge/ (kasko A.1 and A.4).
const SAMPLE_POLICIES_URL = new URL("../../data/sample-policies.json", import.meta.url);

// Reads policies from a JSON file once, and fails right away if the file is wrong.
export class JsonPolicyStore implements PolicyStore {
  private readonly policies: Map<string, Policy>;

  constructor(url: URL = SAMPLE_POLICIES_URL) {
    const policies = parsePolicies(JSON.parse(readFileSync(url, "utf8")));
    this.policies = new Map(policies.map((policy) => [policy.id, policy]));
  }

  async list(): Promise<Policy[]> {
    return [...this.policies.values()];
  }

  async get(id: string): Promise<Policy | undefined> {
    return this.policies.get(id);
  }
}

// Exported for tests.
export function parsePolicies(value: unknown): Policy[] {
  if (!Array.isArray(value)) throw new Error("Poliçe dosyası bir dizi olmalı.");
  const ids = new Set<string>();
  return value.map((item: unknown, i) => {
    const { id, title, lines } = (item ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(id)) {
      throw new Error(`${i + 1}. poliçenin id'si küçük harf, rakam ve tireden oluşmalı, örn. police-ornek-kasko.`);
    }
    if (ids.has(id)) throw new Error(`Poliçe id'si iki kez kullanılmış: ${id}`);
    ids.add(id);
    if (typeof title !== "string" || !Array.isArray(lines) || !lines.every((line) => typeof line === "string")) {
      throw new Error(`${id}: title (string) ve lines (string dizisi) gerekli.`);
    }
    return { id, title, lines };
  });
}
