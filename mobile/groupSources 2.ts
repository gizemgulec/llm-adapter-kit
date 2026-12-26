export type Source = {
  id: string;
  title: string;
  content: string;
  score: number;
};

export type SourceGroup = { title: string; parts: Source[] };

// The backend splits a long article into parts that share its title. Shows such an article once,
// with its parts in the order of the text ("trafik-b-4-2" before "trafik-b-4-10").
export function groupSources(sources: Source[]): SourceGroup[] {
  const groups = new Map<string, Source[]>();
  for (const source of sources) {
    groups.set(source.title, [...(groups.get(source.title) ?? []), source]);
  }
  return [...groups].map(([title, parts]) => ({
    title,
    parts: parts.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true })),
  }));
}
