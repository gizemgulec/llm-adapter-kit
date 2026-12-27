import { keepFirstLabel } from "./answerFormat.js";
import { DONT_KNOW_ANSWER, citedSources } from "./citations.js";
import type { RetrievedDocument } from "./documents.js";
import { ProviderUnavailableError, describeError } from "./errors.js";
import { isRetryable } from "./retry.js";

// Passes the answer on only once it has cited a retrieved document, and replaces it with
// DONT_KNOW_ANSWER if it never does. An uncited answer isn't based on the documents: asked about the
// no-claims discount, the model invented a rule and attributed it to the general terms, every time.
// The prompt forbids this, but only a check can guarantee it. It doesn't catch an invented sentence
// in an answer that also cites a document.
export async function* onlyGrounded(
  answer: AsyncIterable<string>,
  sources: RetrievedDocument[]
): AsyncIterable<string> {
  let held = "";
  let grounded = false;
  let labelled = false;
  const oneLabel = (piece: string) => {
    const result = keepFirstLabel(piece, labelled);
    labelled = result.labelled;
    return result.text;
  };
  for await (const text of answer) {
    held += text;
    // Only up to the last "]": a chunk can end inside an id, and "kasko-a-1" is also the start of "kasko-a-1-2".
    grounded ||= citedSources(held.slice(0, held.lastIndexOf("]") + 1), sources).length > 0;
    if (!grounded) continue;
    // The headline is the last line. Later lines are held back until complete, so its label can be corrected
    // or, if it is a second one, removed.
    const lineStart = held.lastIndexOf("\n");
    const ready = lineStart === -1 ? held : held.slice(0, lineStart);
    held = held.slice(ready.length);
    const lines = oneLabel(ready);
    if (lines) yield lines;
  }
  if (grounded) {
    const rest = oneLabel(held);
    if (rest) yield rest;
  } else {
    console.log("[Kaynaksız cevap gösterilmedi]:", held.trim());
    yield DONT_KNOW_ANSWER;
  }
}

// Starts the answer over, once, if it is cut off before any of it was passed on. Gemini sometimes ends a stream
// in the middle ("Incomplete JSON segment at the end"). FallbackProvider can't retry after the first chunk, but
// onlyGrounded holds the text back until the first citation, so here it is known whether the user saw any.
// Once something was passed on, the error goes to the caller: a second answer would repeat the text.
export async function* restartIfCutOff(start: () => AsyncIterable<string>): AsyncIterable<string> {
  let shown = false;
  try {
    for await (const text of start()) {
      shown = true;
      yield text;
    }
  } catch (err) {
    // ProviderUnavailableError: every provider was already tried, or the stream hung for the full time limit.
    if (shown || err instanceof ProviderUnavailableError || !isRetryable(err)) throw err;
    console.log(`[Cevap yarıda kesildi, baştan deneniyor]: ${describeError(err)}`);
    yield* start();
  }
}
