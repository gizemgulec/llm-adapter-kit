// A document id such as "kasko-cam". Requiring a hyphen leaves other bracketed text alone, e.g. "[not]".
const ID = String.raw`(?:Kaynak(?:lar)?:\s*)?[a-z0-9]+(?:-[a-z0-9]+)+`;
// Anything after the first id is dropped too: the model sometimes adds more, e.g. "[trafik-a-6-1, f]".
const TAG = String.raw`\s*\[${ID}(?![a-z0-9-])[^\]]*\]`;
// Tags separated by commas go together with the commas: "Hayır [a-1], [b-2]." becomes "Hayır."
const CITATION = new RegExp(String.raw`${TAG}(?:\s*,${TAG})*`, "gi");
const UNFINISHED_BRACKET = /\s*\[[^\]]*$/;

// An answer has a line with a label and a headline, such as "OLUMSUZ: Genellikle ödemez". Keep the labels in
// sync with src/domain/llm/answerFormat.ts in the root project.
export type Verdict = "yes" | "no" | "caution" | "info";
const VERDICTS: Record<string, Verdict> = { OLUMLU: "yes", OLUMSUZ: "no", DİKKAT: "caution", BİLGİ: "info" };
// The headline is the last line, but the model sometimes puts it first or continues on the same line, so it is
// found anywhere and ends with the line or with a citation. "OL+" allows a misspelling the model has made.
const HEADLINE = /(?:^|\s)(OL+UMLU|OL+UMSUZ|DİKKAT|BİLGİ):[ \t]*([^\n[]*)(?:\[[^\]\n]*\][.,]?)?/;
const MAX_HEADLINE_LENGTH = 80;

// An answer split for display. Without a label ("Bu konuda bilgim yok.", errors), it is all body.
export function parseAnswer(
  content: string,
  streaming: boolean
): { verdict?: Verdict; headline: string; body: string } {
  const match = HEADLINE.exec(content);
  const verdict = VERDICTS[(match?.[1] ?? "").replace(/L+/, "L")];
  const headline = (match?.[2] ?? "").trim().replace(/\.$/, "");
  if (!match || !verdict || !headline) return { headline: "", body: displayAnswer(content, streaming) };

  const before = content.slice(0, match.index);
  const after = content.slice(match.index + match[0].length);
  // The model sometimes writes its whole answer on this line, which is too much for a headline.
  const tooLong = headline.length > MAX_HEADLINE_LENGTH;
  const body = displayAnswer([before, tooLong ? headline : "", after].join("\n"), streaming).trim();
  return tooLong ? { headline: "", body } : { verdict, headline, body };
}

// The answer as shown to the user, without citation tags like [kasko-cam] or [Kaynak: a-b, c-d]:
// the cited documents are already listed under the answer. Display only: the message keeps the
// original text, which is what goes back to the model as history.
// While streaming, a tag can arrive in pieces, so an unclosed bracket at the end is hidden too.
export function displayAnswer(content: string, streaming: boolean): string {
  const text = content.replace(CITATION, "");
  return streaming ? text.replace(UNFINISHED_BRACKET, "") : text;
}
