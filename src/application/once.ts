// A finished text as a stream with one chunk.
export async function* once(text: string): AsyncIterable<string> {
  yield text;
}
