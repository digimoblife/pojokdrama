import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin, ADMIN_PATH } from "@/lib/admin-auth";
import { countProblemSources } from "@/lib/admin-data";

const fmt = (d: Date) => d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

export default async function Summary() {
  await requireAdmin();
  const t = schema.titles;
  const [counts] = await db.select({
    total: sql<number>`count(*)::int`,
    published: sql<number>`count(*) filter (where ${t.status}='published')::int`,
    draft: sql<number>`count(*) filter (where ${t.status}='draft')::int`,
    series: sql<number>`count(*) filter (where ${t.type}='series')::int`,
  }).from(t);
  const [{ eps }] = await db.select({ eps: sql<number>`count(*)::int` }).from(schema.episodes);
  const problems = await countProblemSources();
  const logs = await db.select({ a: schema.auditLogs, who: schema.users.name }).from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.adminId)).orderBy(desc(schema.auditLogs.at)).limit(8);

  const kpi: [string, number | string, string?][] = [
    ["Judul di katalog", counts.total],
    ["Terbit", counts.published],
    ["Draft", counts.draft],
    ["Serial", counts.series],
    ["Episode", eps],
    ["Video bermasalah", problems, problems ? "dn" : undefined],
  ];

  return (
    <>
      <div className="pgh"><div><h1>Ringkasan</h1><p>Kondisi katalog saat ini.</p></div>
        <div className="tools"><Link className="btn pri" href={`${ADMIN_PATH}/katalog/impor`}>Impor katalog</Link></div></div>
      <div className="kp k3">
        {kpi.map(([l, v, c]) => (
          <div className="card" key={l}><div className="l">{l}</div><div className={`v ${c ?? ""}`}>{v}</div></div>
        ))}
      </div>
      <div className="card">
        <h2>Aktivitas admin terbaru</h2>
        {logs.length === 0 ? <p className="mu2">Belum ada aktivitas.</p> : (
          <div className="tl">
            {logs.map(({ a, who }) => <div key={a.id}><span>{fmt(a.at)}</span><p>{who ?? "—"}: {a.action}</p></div>)}
          </div>
        )}
      </div>
    </>
  );
}
