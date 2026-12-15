import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { getMode, type Mode } from "./config";
import { ApiError } from "./http";
import { validateSync, type SyncIn } from "./payload";
import { applyPlan, buildPlan, type Plan, type Summary } from "./sync";

export type Actor = { tokenId: number | null; ip: string | null };
const PREVIEW_TTL_MS = 30 * 60e3;
const newId = (p: string) => `${p}_${randomBytes(9).toString("base64url")}`;

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}
export const hashOf = (v: unknown) => createHash("sha256").update(stable(v)).digest("hex");

type TitleResult = { source_slug: string; title_id: number | null; action: "created" | "updated" | "unchanged" | "blocked" | "would_create" | "would_update"; poster_status: "queued" | "none" | "unchanged" };
type Stored = { changes: Plan["changes"]; decisions: Plan["decisions"]; titles: TitleResult[] };

function plain(raw: unknown): SyncIn {
  const v = validateSync(raw);
  if (!v.ok) throw new ApiError("VALIDATION_ERROR", "Payload tidak valid", v.details);
  return v.value;
}

function titleResults(plan: Plan, applied: boolean, ids: Map<string, number>): TitleResult[] {
  return plan.items.map((i) => {
    const blocked = i.link === "blocked";
    const changed = i.link === "new" || i.patchFields.length > 0 || i.mapping || i.eps.some((e) => e.kind !== "unchanged");
    const action: TitleResult["action"] = blocked ? "blocked" : !changed ? "unchanged" : i.link === "new" ? (applied ? "created" : "would_create") : (applied ? "updated" : "would_update");
    return { source_slug: i.slug, title_id: ids.get(i.slug) ?? i.existing?.id ?? null, action, poster_status: i.poster };
  });
}

export function serialize(run: typeof schema.syncRuns.$inferSelect) {
  const st = (run.changes ?? { changes: [], decisions: [], titles: [] }) as Stored;
  return {
    preview_id: run.kind === "preview" ? run.id : undefined, expires_at: run.kind === "preview" ? run.expiresAt?.toISOString() ?? null : undefined,
    sync_run_id: run.kind === "commit" ? run.id : undefined,
    kind: run.kind, status: run.status, mode: run.mode, applied: run.kind === "commit" && (run.status === "ok" || run.status === "rolled_back"),
    created_at: run.createdAt.toISOString(),
    summary: run.summary, changes: st.changes, titles: st.titles, decisions: st.decisions,
    conflicts: run.conflicts ?? [], warnings: run.warnings ?? [], title_ids: run.titleIds ?? [],
  };
}

export async function previewSync(raw: unknown, actor: Actor) {
  const mode = await getMode();
  if (mode === "off") throw new ApiError("FORBIDDEN", "Sinkronisasi dimatikan (kill switch aktif)");
  const input = plain(raw);
  const plan = await buildPlan(input, mode);
  const [run] = await db.insert(schema.syncRuns).values({
    id: newId("prev"), kind: "preview", status: "ok", tokenId: actor.tokenId, ip: actor.ip, source: input.source, mode,
    payload: raw as object, expiresAt: new Date(Date.now() + PREVIEW_TTL_MS), summary: plan.summary,
    changes: { changes: plan.changes, decisions: plan.decisions, titles: titleResults(plan, false, new Map()) } satisfies Stored,
    conflicts: plan.conflicts, warnings: plan.warnings,
  }).returning();
  return serialize(run);
}

export type CommitResult = { body: ReturnType<typeof serialize> & { idempotent_replay?: boolean }; wrote: boolean; posters: number };

export async function commitSync(args: { previewId?: string; payload?: unknown }, idemKey: string, actor: Actor): Promise<CommitResult> {
  const mode = await getMode();
  if (mode === "off") throw new ApiError("FORBIDDEN", "Sinkronisasi dimatikan (kill switch aktif)");
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(idemKey)) throw new ApiError("VALIDATION_ERROR", "Header Idempotency-Key wajib diisi (8-128 karakter: huruf, angka, . _ : -)");
  if (!args.previewId === !args.payload) throw new ApiError("VALIDATION_ERROR", "Kirim tepat satu dari preview_id atau payload sinkronisasi");
  const requestHash = hashOf(args.previewId ? { preview_id: args.previewId } : args.payload);

  const runId = newId("run");
  const [claimed] = await db.insert(schema.syncRuns).values({ id: runId, kind: "commit", status: "running", tokenId: actor.tokenId, ip: actor.ip, idempotencyKey: idemKey, requestHash, mode })
    .onConflictDoNothing({ target: schema.syncRuns.idempotencyKey }).returning();
  if (!claimed) {
    const [prev] = await db.select().from(schema.syncRuns).where(eq(schema.syncRuns.idempotencyKey, idemKey)).limit(1);
    if (!prev || prev.requestHash !== requestHash) throw new ApiError("IDEMPOTENCY_CONFLICT", "Idempotency-Key ini sudah dipakai untuk permintaan yang berbeda");
    if (prev.status === "running") throw new ApiError("IDEMPOTENCY_CONFLICT", "Permintaan dengan Idempotency-Key ini masih diproses");
    return { body: { ...serialize(prev), idempotent_replay: true }, wrote: false, posters: 0 };
  }

  try {
    let raw = args.payload;
    if (args.previewId) {
      const [pv] = await db.select().from(schema.syncRuns).where(and(eq(schema.syncRuns.id, args.previewId), eq(schema.syncRuns.kind, "preview"))).limit(1);
      if (!pv) throw new ApiError("NOT_FOUND", "preview_id tidak ditemukan");
      if (!pv.expiresAt || pv.expiresAt.getTime() < Date.now()) throw new ApiError("CONFLICT", "preview_id sudah kedaluwarsa, jalankan preview lagi");
      raw = pv.payload;
    }
    const input = plain(raw);
    const plan = await buildPlan(input, mode);
    let applied: Awaited<ReturnType<typeof applyPlan>> | null = null;
    const shadow = mode === "shadow";
    if (!shadow) applied = await applyPlan(plan);
    const conflicts = [...plan.conflicts, ...(applied?.errors ?? [])];
    const idBySlug = await slugIds(input.source, applied?.titleIds ?? []);
    const results = titleResults(plan, !shadow, idBySlug).map((r) => applied?.errors.some((e) => e.source_slug === r.source_slug) ? { ...r, action: "blocked" as const } : r);
    const summary: Summary = { ...plan.summary, conflicts: conflicts.length };
    const status = shadow ? "shadow" : applied && applied.errors.length && !applied.titleIds.length ? "failed" : "ok";
    const [row] = await db.update(schema.syncRuns).set({
      status, source: input.source, summary, undo: applied?.undo ?? [], titleIds: applied?.titleIds ?? [],
      changes: { changes: plan.changes, decisions: plan.decisions, titles: results } satisfies Stored, conflicts, warnings: plan.warnings,
    }).where(eq(schema.syncRuns.id, runId)).returning();
    return { body: serialize(row), wrote: !!applied?.titleIds.length, posters: applied?.posters ?? 0 };
  } catch (e) {
    await db.update(schema.syncRuns).set({ status: "failed", conflicts: [{ code: e instanceof ApiError ? e.code : "INTERNAL", message: e instanceof Error ? e.message.slice(0, 300) : "gagal" }] }).where(eq(schema.syncRuns.id, runId));
    throw e;
  }
}

async function slugIds(source: string, titleIds: number[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (!titleIds.length) return m;
  const rows = await db.select({ slug: schema.titleExternalIds.sourceSlug, id: schema.titleExternalIds.titleId }).from(schema.titleExternalIds)
    .where(and(eq(schema.titleExternalIds.source, source), inArray(schema.titleExternalIds.titleId, titleIds)));
  for (const r of rows) m.set(r.slug, r.id);
  return m;
}

export type { Mode };
