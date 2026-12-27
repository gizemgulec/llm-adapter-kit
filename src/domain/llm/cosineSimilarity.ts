// How similar two vectors are: close to 1 means very similar, close to 0 unrelated.
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    const valueA = a[i]!;
    const valueB = b[i]!;
    dot += valueA * valueB;
    normA += valueA * valueA;
    normB += valueB * valueB;
  }

  if (normA === 0 || normB === 0) return 0; // avoids dividing by zero
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
