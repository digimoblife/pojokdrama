"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, audit, requireAdmin } from "@/lib/admin-auth";
import { MODES, setMode, type Mode } from "@/lib/catalog-api/config";
import { SCOPES, createToken, revokeToken, type Scope } from "@/lib/catalog-api/tokens";
import { rollbackRun } from "@/lib/catalog-api/sync";

const BACK = `${ADMIN_PATH}/integrasi`;
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function go(flash: { ok?: string; err?: string }): never {
  const p = new URLSearchParams();
  if (flash.ok) p.set("ok", flash.ok);
  if (flash.err) p.set("err", flash.err);
  redirect(`${BACK}?${p}`);
}

export async function saveMode(fd: FormData) {
  const admin = await requireAdmin();
  const m = str(fd, "mode") as Mode;
  if (!(MODES as readonly string[]).includes(m)) go({ err: "Mode tidak valid." });
  await setMode(m);
  await audit(admin.id, `Mode sinkronisasi katalog diubah menjadi ${m}`, "catalog_api", "mode");
  go({ ok: `Mode sinkronisasi: ${m}.` });
}

export type TokenState = { token?: string; name?: string; error?: string } | null;

/** Token asli hanya dikembalikan di sini, sekali, ke formulir pembuatnya. */
export async function makeToken(_: TokenState, fd: FormData): Promise<TokenState> {
  const admin = await requireAdmin();
  const name = str(fd, "name");
  if (name.length < 2) return { error: "Beri nama token (minimal 2 huruf)." };
  const scopes = SCOPES.filter((s) => fd.get(`scope:${s}`) === "on") as Scope[];
  if (!scopes.length) return { error: "Pilih minimal satu scope." };
  const days = parseInt(str(fd, "days"), 10);
  if (!Number.isInteger(days) || days < 0 || days > 3650) return { error: "Masa berlaku 0 (tanpa batas) sampai 3650 hari." };
  const { id, token } = await createToken({ name, scopes, expiresAt: days ? new Date(Date.now() + days * 864e5) : null, adminId: admin.id });
  await audit(admin.id, `Token integrasi dibuat: ${name} (${scopes.join(", ")})`, "api_token", id);
  revalidatePath(BACK);
  return { token, name };
}

export async function revokeTokenAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseInt(str(fd, "id"), 10);
  if (!Number.isInteger(id)) go({ err: "Token tidak valid." });
  await revokeToken(id);
  await audit(admin.id, `Token integrasi #${id} dicabut`, "api_token", id);
  go({ ok: "Token dicabut." });
}

export async function linkTitle(fd: FormData) {
  const admin = await requireAdmin();
  const titleId = parseInt(str(fd, "title_id"), 10);
  const source = str(fd, "source").toLowerCase();
  const slug = str(fd, "source_slug");
  if (!Number.isInteger(titleId) || !/^[a-z0-9_-]{1,40}$/.test(source) || !slug) go({ err: "Isi ID judul, sumber, dan source_slug." });
  const [t] = await db.select({ id: schema.titles.id }).from(schema.titles).where(eq(schema.titles.id, titleId)).limit(1);
  if (!t) go({ err: `Judul #${titleId} tidak ditemukan.` });
  const [row] = await db.insert(schema.titleExternalIds).values({ titleId, source, sourceSlug: slug, linkedBy: "manual" }).onConflictDoNothing().returning();
  if (!row) go({ err: `${source}:${slug} sudah dipetakan.` });
  await audit(admin.id, `Judul #${titleId} ditautkan ke ${source}:${slug}`, "title_external_id", row.id);
  go({ ok: `Judul #${titleId} ditautkan ke ${source}:${slug}.` });
}

export async function rollbackAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = str(fd, "id");
  const r = await rollbackRun(id);
  if (!r.ok) go({ err: r.message });
  await audit(admin.id, `Rollback sync run ${id}: ${r.reverted} langkah dibalik`, "sync_run", id);
  revalidatePath("/", "layout");
  revalidatePath("/sitemap.xml");
  go({ ok: `Sync run ${id} dibalik (${r.reverted} langkah).` });
}
