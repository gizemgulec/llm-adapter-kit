import { fetch } from "expo/fetch";
import type { PolicySummary } from "../types";
import { BACKEND_URL } from "./backend";

const TIMEOUT_MS = 10_000;

// The policies a question can be asked about. Throws when the backend can't be reached.
export async function fetchPolicies(): Promise<PolicySummary[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${BACKEND_URL}/policies`, { signal: controller.signal });
    if (!res.ok) throw new Error(`Sunucu hatası: ${res.status}`);
    const { policies } = (await res.json()) as { policies: PolicySummary[] };
    return policies;
  } finally {
    clearTimeout(timer);
  }
}
