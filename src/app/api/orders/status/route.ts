import { json } from "@/lib/api";
import { hit, limited } from "@/lib/limiter";
import { saweriaOrderView } from "@/lib/orders";
import { getUser } from "@/lib/user-auth";

/** Status order QRIS milik pengguna yang login (dari database). Dipanggil berkala oleh halaman bayar. `qrisId` terisi bila QRIS sudah dibuat. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return json({ error: "login" }, 401);
  const rl = `ostatus:${user.id}`;
  if (limited(rl, 60, 60e3)) return json({ error: "terlalu_sering" }, 429);
  hit(rl, 60e3);
  const inv = new URL(req.url).searchParams.get("inv") ?? "";
  if (!/^PD-\d{8}-[0-9A-F]{8}$/.test(inv)) return json({ error: "bad_request" }, 400);
  const v = await saweriaOrderView(user.id, inv);
  if (!v) return json({ error: "not_found" }, 404);
  return json({ status: v.status, qrisId: v.status === "pending" ? v.qrisId : null });
}
