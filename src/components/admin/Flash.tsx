export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (!ok && !err) return null;
  return (
    <div className="note" role={err ? "alert" : "status"} style={err ? { borderColor: "var(--dt)", color: "var(--dt)" } : { borderColor: "var(--st)" }}>
      {err || ok}
    </div>
  );
}

export type SP = Promise<Record<string, string | string[] | undefined>>;
export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
