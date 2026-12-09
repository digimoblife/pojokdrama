import "server-only";
import { sql, type SQL } from "drizzle-orm";

/* Status pengguna untuk admin (PRD 10.2): Gratis, Premium, Premium Lifetime, Premium berakhir, Diblokir.
   Dihitung dari tabel memberships (sumber kebenaran). */

export const USER_STATUS = {
  gratis: ["Gratis", "b-neu"], premium: ["Premium", "b-pre"], lifetime: ["Premium Lifetime", "b-pre"],
  berakhir: ["Premium berakhir", "b-pk"], blokir: ["Diblokir", "b-bad"],
} as const;
export type UserStatus = keyof typeof USER_STATUS;

export const isLifetimeSql = sql<boolean>`exists (select 1 from memberships m where m.user_id = "users"."id" and m.is_lifetime and m.starts_at <= now())`;
export const activeEndSql = sql<Date | null>`(select max(m.ends_at) from memberships m where m.user_id = "users"."id" and not m.is_lifetime and m.starts_at <= now() and m.ends_at > now())`;
export const anyMemberSql = sql<boolean>`exists (select 1 from memberships m where m.user_id = "users"."id")`;
export const ordersSql = sql<number>`(select count(*)::int from orders o where o.user_id = "users"."id" and o.status = 'paid')`;
export const lastActiveSql = sql<Date | null>`(select max(p.started_at) from play_sessions p where p.user_id = "users"."id")`;

export function statusOf(r: { banned: boolean; lifetime: boolean; activeEnd: Date | string | null; anyMember: boolean }): UserStatus {
  if (r.banned) return "blokir";
  if (r.lifetime) return "lifetime";
  if (r.activeEnd) return "premium";
  return r.anyMember ? "berakhir" : "gratis";
}

export function statusWhere(st: string): SQL | undefined {
  switch (st) {
    case "blokir": return sql`"users"."is_banned"`;
    case "lifetime": return sql`not "users"."is_banned" and ${isLifetimeSql}`;
    case "premium": return sql`not "users"."is_banned" and not ${isLifetimeSql} and ${activeEndSql} is not null`;
    case "berakhir": return sql`not "users"."is_banned" and not ${isLifetimeSql} and ${activeEndSql} is null and ${anyMemberSql}`;
    case "gratis": return sql`not "users"."is_banned" and not ${anyMemberSql}`;
    default: return undefined;
  }
}
