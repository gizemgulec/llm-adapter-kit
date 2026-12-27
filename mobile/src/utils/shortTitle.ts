// The official names of the general terms are too long for one line.
const SHORT_NAMES: [string, string][] = [
  ["Kara Araçları Kasko Sigortası Genel Şartları ", "Kasko Genel Şartları, "],
  ["Karayolları Motorlu Araçlar Zorunlu Mali Sorumluluk (Trafik) Sigortası Genel Şartları ", "Trafik Sigortası Genel Şartları, "],
];

export function shortTitle(title: string): string {
  const name = SHORT_NAMES.find(([official]) => title.startsWith(official));
  return name ? name[1] + title.slice(name[0].length) : title;
}
