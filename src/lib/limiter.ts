/* Pembatas sederhana di memori (cukup untuk satu instance di satu VPS, PRD 10.5).
   Bila aplikasi dijalankan lebih dari satu proses, pindahkan ke PostgreSQL atau Redis. */
const buckets = new Map<string, { n: number; first: number }>();

export function limited(key: string, max: number, windowMs: number): boolean {
  const b = buckets.get(key);
  if (!b || Date.now() - b.first > windowMs) return false;
  return b.n >= max;
}

export function hit(key: string, windowMs: number) {
  const b = buckets.get(key);
  if (!b || Date.now() - b.first > windowMs) buckets.set(key, { n: 1, first: Date.now() });
  else b.n++;
}

export function resetHits(key: string) { buckets.set(key, { n: 0, first: Date.now() }); }
