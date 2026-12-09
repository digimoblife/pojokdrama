import { sql } from "drizzle-orm";
import { db, schema } from "@/db";

export * from "./tickets-core";

/** Tiket yang menunggu balasan pengguna lebih dari 7 hari ditutup otomatis (dijalankan saat halaman tiket dibuka). */
export async function sweepTickets() {
  const t = schema.tickets;
  await db.update(t).set({ status: "closed" }).where(sql`${t.status} = 'waiting_user' and ${t.lastMessageAt} < now() - interval '7 days'`);
}

export async function countAdminUnread() {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.tickets)
    .where(sql`${schema.tickets.adminUnread} and ${schema.tickets.status} not in ('closed')`);
  return r.n;
}
