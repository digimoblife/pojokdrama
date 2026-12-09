import Link from "next/link";

/** Navigasi halaman katalog. Tautan biasa (?page=N) agar bisa dirayapi mesin pencari dan jalan tanpa JavaScript. */
export function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  const nums = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter((n) => n >= 1 && n <= pages));
  const list = [...nums].sort((a, b) => a - b);
  return (
    <nav className="pager" aria-label="Halaman katalog">
      {page > 1 ? <Link className="btn gh" href={href(page - 1)} rel="prev" aria-label="Halaman sebelumnya">‹<span className="pw"> Sebelumnya</span></Link> : <span className="btn gh" aria-disabled="true">‹<span className="pw"> Sebelumnya</span></span>}
      <span className="pnums">
        {list.map((n, i) => (
          <span key={n}>
            {i > 0 && n - list[i - 1] > 1 && <span className="pgap" aria-hidden="true">…</span>}
            {n === page ? <span className="pnum on" aria-current="page">{n}</span> : <Link className="pnum" href={href(n)}>{n}</Link>}
          </span>
        ))}
      </span>
      {page < pages ? <Link className="btn gh" href={href(page + 1)} rel="next" aria-label="Halaman berikutnya"><span className="pw">Berikutnya </span>›</Link> : <span className="btn gh" aria-disabled="true"><span className="pw">Berikutnya </span>›</span>}
    </nav>
  );
}
