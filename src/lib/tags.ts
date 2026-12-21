/* Tag genre disimpan dalam bahasa Inggris karena hub genre (lib/hubs.ts) mencocokkan nama Inggris.
   Data upload sering memakai nama Indonesia ("Romantis", "Sejarah") atau membawa sisa metadata
   ("Crime Distributor: Hive Media"); keduanya membuat judul tidak muncul di hub genre. */

const ALIAS: Record<string, string[]> = {
  romantis: ["Romance"], romansa: ["Romance"], romantic: ["Romance"],
  komedi: ["Comedy"], "komedi romantis": ["Romance", "Comedy"], "romantic comedy": ["Romance", "Comedy"],
  "romantic-comedy": ["Romance", "Comedy"], romcom: ["Romance", "Comedy"], "rom-com": ["Romance", "Comedy"],
  "action-comedy": ["Action", "Comedy"], "family-comedy": ["Family", "Comedy"], "fantasy-romance": ["Fantasy", "Romance"],
  "suspense-thriller": ["Suspense", "Thriller"], "teen-romance": ["Youth", "Romance"],
  misteri: ["Mystery"], kriminal: ["Crime"], aksi: ["Action"], petualangan: ["Adventure"],
  fantasi: ["Fantasy"], horor: ["Horror"], keluarga: ["Family"], remaja: ["Youth"], teen: ["Youth"],
  sekolah: ["School"], medis: ["Medical"], hukum: ["Law"], legal: ["Law"], sejarah: ["Historical"],
  period: ["Historical"], politik: ["Political"], politic: ["Political"], bisnis: ["Business"],
  kehidupan: ["Life"], musik: ["Music"], olahraga: ["Sports"], sport: ["Sports"], kuliner: ["Food"],
  makanan: ["Food"], militer: ["Military"], perang: ["War"], psikologis: ["Psychological"],
  supranatural: ["Supernatural"], persahabatan: ["Friendship"], dokumenter: ["Documentary"],
  investigasi: ["Investigation"], "balas dendam": ["Revenge"], "web drama": ["Web Drama"],
  "time-travel": ["Time Travel"], police: ["Crime"], detective: ["Crime"], "elderly & family": ["Family"],
};

/** Satu token tag mentah menjadi nol atau lebih tag kanonik. */
export function normalizeTag(raw: string): string[] {
  // "Crime Distributor: Hive Media" -> "Crime"; "Period-1930" -> "Period"
  const x = raw.replace(/\s+Distributor\s*:.*$/i, "").replace(/^Period-.*$/i, "Period").trim();
  if (!x) return [];
  const hit = ALIAS[x.toLowerCase()];
  return hit ?? [x];
}
