import { json, sameOrigin } from "@/lib/api";
import { hit, limited } from "@/lib/limiter";
import { createOrder } from "@/lib/orders";
import { getUser } from "@/lib/user-auth";

/** Buat order pembelian satu kali (tanpa langganan otomatis). Mengembalikan alamat halaman bayar. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const user = await getUser();
  if (!user) return json({ error: "login" }, 401);
  const rl = `order:${user.id}`;
  if (limited(rl, 10, 10 * 60e3)) return json({ error: "Terlalu banyak percobaan. Coba lagi nanti." }, 429);
  hit(rl, 10 * 60e3);
  const b = await req.json().catch(() => null) as { plan?: unknown } | null;
  if (typeof b?.plan !== "string") return json({ error: "bad_request" }, 400);
  const r = await createOrder(user, b.plan);
  if ("error" in r) return json({ error: r.error }, 400);
  return json({ paymentUrl: r.paymentUrl, invoiceNo: r.invoiceNo });
}
