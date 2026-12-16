import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin, ADMIN_PATH } from "@/lib/admin-auth";
import { countProblemSources } from "@/lib/admin-data";
import { addDays, aggregateDay, series, totals, type Totals } from "@/lib/analytics";
import { wibDay } from "@/lib/play";
import { getMode } from "@/lib/catalog-api/config";
import { ORDER_LABEL, ORDER_SEV } from "@/lib/order-labels";
import { first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";
import { Kpi } from "@/components/admin/Kpi";
import { Funnel, LineChart, fmtN } from "@/components/admin/Charts";

const PERIODS = { hari: "Hari ini", "7": "7 hari terakhir", "30": "30 hari terakhir", "90": "90 hari terakhir" } as const;
type Period = keyof typeof PERIODS;
const rp = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;
const when = (d: Date) => d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const WIB = "Asia/Jakarta";
/** Awal hari WIB sebagai batas waktu. */
const startOf = (day: string) => sql`(${day}::date)::timestamp at time zone ${WIB}`;
const endOf = (day: string) => sql`((${day}::date + 1)::timestamp at time zone ${WIB})`;
type Count = { cur: number; prev: number };

export default async function Summary({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const p = (first(sp.p) in PERIODS ? first(sp.p) : "7") as Period;
  const today = wibDay();
  await aggregateDay(today).catch((e) => console.warn("[ringkasan] agregasi hari ini gagal", (e as Error).message));
  const len = p === "hari" ? 1 : Number(p);
  const from = addDays(today, -(len - 1)), to = today;
  const prevTo = addDays(from, -1), prevFrom = addDays(prevTo, -(len - 1));
  const days = Array.from({ length: len }, (_, i) => addDays(from, i));

  const inRange = (col: ReturnType<typeof sql>, a: string, b: string) => sql`${col} >= ${startOf(a)} and ${col} < ${endOf(b)}`;
  const one = async <T extends Record<string, unknown>>(q: ReturnType<typeof sql>) => (await db.execute<T>(q))[0];

  const [cur, prev, trend, signups, subs, orders, perDay, planRows, state, recentOrders, recentUsers, cat, problems, mode, lastRun] = await Promise.all([
    totals(from, to), totals(prevFrom, prevTo),
    series(["visitors"], from, to),
    one<{ cur: number; prev: number }>(sql`select
      count(*) filter (where ${inRange(sql`created_at`, from, to)})::int cur,
      count(*) filter (where ${inRange(sql`created_at`, prevFrom, prevTo)})::int prev from users where role = 'user'`),
    one<{ cur: number; prev: number; manual: number; order: number }>(sql`select
      count(*) filter (where ${inRange(sql`starts_at`, from, to)})::int cur,
      count(*) filter (where ${inRange(sql`starts_at`, prevFrom, prevTo)})::int prev,
      count(*) filter (where ${inRange(sql`starts_at`, from, to)} and source = 'manual')::int manual,
      count(*) filter (where ${inRange(sql`starts_at`, from, to)} and source = 'order')::int "order" from memberships`),
    one<{ n: number; n_prev: number; rev: number; rev_prev: number; pending: number; failed: number }>(sql`select
      count(*) filter (where status = 'paid' and ${inRange(sql`paid_at`, from, to)})::int n,
      count(*) filter (where status = 'paid' and ${inRange(sql`paid_at`, prevFrom, prevTo)})::int n_prev,
      coalesce(sum(amount) filter (where status = 'paid' and ${inRange(sql`paid_at`, from, to)}), 0)::int rev,
      coalesce(sum(amount) filter (where status = 'paid' and ${inRange(sql`paid_at`, prevFrom, prevTo)}), 0)::int rev_prev,
      count(*) filter (where status = 'pending' and (expires_at is null or expires_at > now()))::int pending,
      count(*) filter (where status = 'failed' and ${inRange(sql`created_at`, from, to)})::int failed from orders`),
    db.execute<{ d: string; kind: string; n: number }>(sql`
      select (created_at at time zone ${WIB})::date::text d, 'signup' kind, count(*)::int n from users
        where role = 'user' and ${inRange(sql`created_at`, from, to)} group by 1
      `),
    db.execute<{ name: string; sort: number; active: number; sold: number }>(sql`
      with cur as (
        select distinct on (user_id) user_id, order_id from memberships
        where is_lifetime or ends_at > now() order by user_id, is_lifetime desc, ends_at desc nulls first)
      select coalesce(p.name, 'Manual / gratis') name, coalesce(p.sort, 9999) sort, count(distinct cur.user_id)::int active,
        0 sold from cur left join orders o on o.id = cur.order_id left join plans p on p.id = o.plan_id group by 1, 2
      union all
      select p.name, p.sort, 0, count(*)::int from orders o join plans p on p.id = o.plan_id
        where o.status = 'paid' and ${inRange(sql`o.paid_at`, from, to)} group by 1, 2
      union all
      select name, sort, 0, 0 from plans where is_active`),
    one<{ users: number; active: number; expiring: number }>(sql`select
      (select count(*)::int from users where role = 'user') users,
      count(*) filter (where l or e > now())::int active,
      count(*) filter (where not l and e > now() and e <= now() + interval '7 days')::int expiring
      from (select user_id, bool_or(is_lifetime) l, max(ends_at) e from memberships group by user_id) x`),
    db.select({ o: schema.orders, plan: schema.plans.name, name: schema.users.name }).from(schema.orders)
      .innerJoin(schema.users, eq(schema.users.id, schema.orders.userId)).innerJoin(schema.plans, eq(schema.plans.id, schema.orders.planId))
      .orderBy(desc(schema.orders.createdAt)).limit(6),
    db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, at: schema.users.createdAt, google: schema.users.googleId })
      .from(schema.users).where(eq(schema.users.role, "user")).orderBy(desc(schema.users.createdAt)).limit(6),
    one<{ published: number; draft: number; quarantine: number; episodes: number; tickets: number; unread: number }>(sql`select
      (select count(*) from titles where status = 'published')::int published,
      (select count(*) from titles where status = 'draft')::int draft,
      (select count(*) from titles where status = 'draft' and quarantine_reason is not null)::int quarantine,
      (select count(*) from episodes where status = 'ok')::int episodes,
      (select count(*) from tickets where status in ('new','in_progress','waiting_user'))::int tickets,
      (select count(*) from tickets where admin_unread)::int unread`),
    countProblemSources(),
    getMode(),
    one<{ at: Date; status: string } | { at: null; status: null }>(sql`select created_at at, status from sync_runs where kind = 'commit' order by created_at desc limit 1`),
  ]);

  const g = (t: Totals, k: string) => t[k] ?? 0;
  const by = (kind: string) => days.map((d) => perDay.find((r) => r.d === d && r.kind === kind)?.n ?? 0);
  const signupDaily = by("signup");
  const planMap = new Map<string, { name: string; sort: number; active: number; sold: number }>();
  for (const r of planRows) {
    const x = planMap.get(r.name) ?? { name: r.name, sort: r.sort, active: 0, sold: 0 };
    x.active += r.active; x.sold += r.sold; planMap.set(r.name, x);
  }
  const plans = [...planMap.values()].filter((x) => x.name !== "Manual / gratis" || x.active > 0).sort((a, b) => b.active - a.active || b.sold - a.sold || a.sort - b.sort);
  const sn: Count = { cur: signups.cur, prev: signups.prev };
  const conv = g(cur, "visitors") > 0 ? (orders.n / g(cur, "visitors")) * 100 : 0;
  const attention: { label: string; value: string; href: string; hot: boolean }[] = [
    { label: "Tiket terbuka", value: `${cat.tickets}${cat.unread ? ` (${cat.unread} baru)` : ""}`, href: "/tiket", hot: cat.unread > 0 },
    { label: "Video bermasalah", value: String(problems), href: "/video", hot: problems > 0 },
    { label: "Order menunggu bayar", value: String(orders.pending), href: "/transaksi?status=pending", hot: false },
    { label: "Premium segera berakhir (7 hari)", value: String(state.expiring), href: "/pengguna", hot: false },
    { label: "Judul draft", value: `${cat.draft}${cat.quarantine ? ` (${cat.quarantine} quarantine)` : ""}`, href: "/katalog", hot: cat.quarantine > 0 },
  ];

  return (
    <>
      <div className="pgh">
        <div><h1>Ringkasan</h1><p>Pengunjung, pendaftaran, langganan, dan transaksi. {len === 1 ? "Hari ini" : `${len} hari terakhir`}, dibandingkan dengan periode sebelumnya yang sama panjang.</p></div>
        <form className="tools" method="get">
          <Select name="p" ariaLabel="Periode" defaultValue={p} options={Object.entries(PERIODS).map(([value, label]) => ({ value, label }))} />
          <button className="btn gh" type="submit">Terapkan</button>
        </form>
      </div>

      <div className="kp">
        <Kpi label="Pengunjung" now={g(cur, "visitors")} prev={g(prev, "visitors")} min={10} />
        <Kpi label="Pendaftaran" now={sn.cur} prev={sn.prev} min={5} hint={`${state.users.toLocaleString("id-ID")} pengguna total`} />
        <Kpi label="Langganan baru" now={subs.cur} prev={subs.prev} min={3} hint={`${subs.order} dari pembelian, ${subs.manual} manual`} />
        <Kpi label="Pendapatan" now={orders.rev} prev={orders.rev_prev} min={10000} fmt={rp} hint={`${orders.n} transaksi berhasil`} />
      </div>

      <div className="kp" style={{ marginTop: 14 }}>
        <div className="card"><div className="l">Premium aktif sekarang</div><div className="v">{fmtN(state.active)}</div><div className="d up">{state.expiring ? `${state.expiring} berakhir dalam 7 hari` : " "}</div></div>
        <div className="card"><div className="l">Transaksi berhasil</div><div className="v">{fmtN(orders.n)}</div><div className="d up">{orders.pending ? `${orders.pending} menunggu bayar` : " "}{orders.failed ? ` · ${orders.failed} gagal` : ""}</div></div>
        <div className="card"><div className="l">Konversi pengunjung ke bayar</div><div className="v">{conv.toFixed(conv < 10 && conv > 0 ? 1 : 0).replace(".", ",")}%</div><div className="d up">{fmtN(g(cur, "visitors"))} pengunjung</div></div>
        <div className="card"><div className="l">Rata-rata per transaksi</div><div className="v">{rp(orders.n ? orders.rev / orders.n : 0)}</div><div className="d up"> </div></div>
      </div>

      <div className="g2" style={{ marginTop: 18 }}>
        <div className="card"><h2>Pengunjung dan pendaftaran</h2>
          {len > 1
            ? <LineChart days={days} series={[{ name: "Pengunjung", color: "var(--pr)", values: trend.values.visitors }, { name: "Pendaftaran", color: "var(--pf)", values: signupDaily }]} />
            : <p className="mu2">Pilih periode lebih dari satu hari untuk melihat tren.</p>}
        </div>
        <div className="card"><h2>Paket terlaris</h2>
          <p className="mu" style={{ fontSize: 12, margin: "4px 0 10px" }}>Jumlah pengguna yang saat ini memakai paket tersebut. Angka kecil menunjukkan terjual dalam periode terpilih.</p>
          <div className="tl">
            {plans.length === 0 && <div style={{ gridTemplateColumns: "minmax(0,1fr)" }}><p className="mu2">Belum ada paket.</p></div>}
            {plans.map((x) => (
              <div key={x.name} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                <p><b>{x.name}</b>{x.sold > 0 && <span className="mu" style={{ marginLeft: 8, fontSize: 12 }}>{x.sold} terjual</span>}</p>
                <span style={{ color: "var(--tx)", fontWeight: 800 }}>{fmtN(x.active)} pengguna</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="g2" style={{ marginTop: 18 }}>
        <div className="card">
          <h2>Perlu perhatian</h2>
          <div className="tl" style={{ marginTop: 10 }}>
            {attention.map((x) => (
              <div key={x.label} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                <Link href={`${ADMIN_PATH}${x.href}`}>{x.label}</Link>
                <span className={x.hot ? "sev hi" : ""} style={x.hot ? undefined : { color: "var(--tx)", fontWeight: 700 }}>{x.value}</span>
              </div>
            ))}
          </div>
          <p className="mu" style={{ fontSize: 12, marginTop: 12 }}>
            Katalog: {fmtN(cat.published)} judul terbit, {fmtN(cat.episodes)} episode tayang. API katalog mode <b>{mode}</b>
            {lastRun?.at ? `, sinkronisasi terakhir ${when(lastRun.at as Date)} (${lastRun.status})` : ", belum ada sinkronisasi"}.
          </p>
        </div>
        <div className="card"><h2>Corong konversi</h2>
          <Funnel steps={[
            ["Pengunjung", g(cur, "visitors")],
            ["Daftar akun", g(cur, "signups")],
            ["Kuota habis", g(cur, "quota_block_visitors")],
            ["Mulai checkout", g(cur, "checkout_visitors")],
            ["Bayar", g(cur, "purchases")],
          ]} />
        </div>
      </div>

      <div className="g2" style={{ marginTop: 18 }}>
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><h2>Transaksi terbaru</h2><Link href={`${ADMIN_PATH}/transaksi`}>Lihat semua</Link></div>
          <div className="tw" style={{ marginTop: 10 }}><table><tbody>
            {recentOrders.length === 0 && <tr><td className="mu2">Belum ada transaksi.</td></tr>}
            {recentOrders.map(({ o, plan, name }) => (
              <tr key={o.id}>
                <td><Link href={`${ADMIN_PATH}/transaksi/${o.id}`}><b>{o.invoiceNo}</b></Link><div className="mu2">{name} · {plan}</div></td>
                <td className="num">{rp(o.amount)}</td>
                <td><span className={`sev ${ORDER_SEV[o.status]}`}>{ORDER_LABEL[o.status]}</span></td>
              </tr>
            ))}
          </tbody></table></div>
        </div>
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><h2>Pendaftar terbaru</h2><Link href={`${ADMIN_PATH}/pengguna`}>Lihat semua</Link></div>
          <div className="tw" style={{ marginTop: 10 }}><table><tbody>
            {recentUsers.length === 0 && <tr><td className="mu2">Belum ada pengguna.</td></tr>}
            {recentUsers.map((u) => (
              <tr key={u.id}>
                <td><Link href={`${ADMIN_PATH}/pengguna/${u.id}`}><b>{u.name}</b></Link><div className="mu2">{u.email}{u.google ? " · Google" : ""}</div></td>
                <td>{when(u.at)}</td>
              </tr>
            ))}
          </tbody></table></div>
        </div>
      </div>
    </>
  );
}
