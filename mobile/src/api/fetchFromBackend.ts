// expo/fetch supports reading the response body as a stream; React Native's built-in fetch does not.
import { fetch } from "expo/fetch";
import { BACKEND_URL } from "./backend";

const WAKE_UP_DELAY_MS = 2_000;

// Requests a path from the backend. Tries once more after a 502: on free hosting, the server sleeps when nobody
// uses it, and the request that wakes it up can get this error from the provider before the server has started.
export async function fetchFromBackend(path: string, init: Parameters<typeof fetch>[1] & { signal: AbortSignal }) {
  const res = await fetch(`${BACKEND_URL}${path}`, init);
  if (res.status !== 502) return res;
  await new Promise((resolve) => setTimeout(resolve, WAKE_UP_DELAY_MS));
  return fetch(`${BACKEND_URL}${path}`, init);
}
