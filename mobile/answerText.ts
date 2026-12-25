// A document id such as "kasko-cam". Requiring a hyphen leaves other bracketed text alone, e.g. "[not]".
const ID = String.raw`(?:Kaynak(?:lar)?:\s*)?[a-z0-9]+(?:-[a-z0-9]+)+`;
// Anything after the first id is dropped too: the model sometimes adds more, e.g. "[trafik-a-6-1, f]".
const CITATION = new RegExp(String.raw`\s*\[${ID}(?![a-z0-9-])[^\]]*\]`, "gi");
const UNFINISHED_BRACKET = /\s*\[[^\]]*$/;

// The answer as shown to the user, without citation tags like [kasko-cam] or [Kaynak: a-b, c-d]:
// the cited documents are already listed under the answer. Display only: the message keeps the
// original text, which is what goes back to the model as history.
// While streaming, a tag can arrive in pieces, so an unclosed bracket at the end is hidden too.
export function displayAnswer(content: string, streaming: boolean): string {
  const text = content.replace(CITATION, "");
  return streaming ? text.replace(UNFINISHED_BRACKET, "") : text;
}
