import type { Source } from "../types";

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

// The official names of the general terms are too long for one line.
const SHORT_NAMES: [string, string][] = [
  ["Kara Araçları Kasko Sigortası Genel Şartları ", "Kasko Genel Şartları, "],
  ["Karayolları Motorlu Araçlar Zorunlu Mali Sorumluluk (Trafik) Sigortası Genel Şartları ", "Trafik Sigortası Genel Şartları, "],
];

export function shortTitle(title: string): string {
  const name = SHORT_NAMES.find(([official]) => title.startsWith(official));
  return name ? name[1] + title.slice(name[0].length) : title;
}
