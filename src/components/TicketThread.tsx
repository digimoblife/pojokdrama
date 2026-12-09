import { STATUS, type Status } from "@/lib/tickets";

type Msg = { id: number; author: "user" | "admin" | "note"; body: string; createdAt: Date };
const when = (d: Date) => d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

/** Garis progres tiket: Baru → Diproses → Selesai. */
export function TicketProgress({ status }: { status: Status }) {
  const step = status === "new" ? 0 : status === "in_progress" || status === "waiting_user" ? 1 : 2;
  const labels = ["Baru", "Diproses", status === "closed" ? "Ditutup" : "Selesai"];
  return (
    <ol className="tkp" aria-label={`Status tiket: ${STATUS[status]}`}>
      {labels.map((l, i) => <li key={l} className={i < step ? "done" : i === step ? "cur" : ""}><span>{i < step ? "✓" : i + 1}</span>{l}</li>)}
    </ol>
  );
}

/** Percakapan tiket. `viewer` menentukan sisi "saya" (kanan) dan apakah catatan internal tampil. */
export function TicketThread({ messages, viewer }: { messages: Msg[]; viewer: "user" | "admin" }) {
  return (
    <div className="tkt">
      {messages.filter((m) => viewer === "admin" || m.author !== "note").map((m) => (
        <div key={m.id} className={`tkm ${m.author === viewer ? "me" : "other"}${m.author === "note" ? " note" : ""}`}>
          <div className="who">{m.author === "note" ? "Catatan internal" : m.author === "admin" ? "Admin PojokDrama" : "Pengguna"} · {when(m.createdAt)}</div>
          <p>{m.body}</p>
        </div>
      ))}
    </div>
  );
}
