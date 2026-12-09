"use server";

import { redirect } from "next/navigation";
import { limited, hit } from "@/lib/limiter";
import { createOrder } from "@/lib/orders";
import { requireUser } from "@/lib/user-auth";

/** Beli paket sekali bayar (tanpa langganan otomatis), lalu arahkan ke halaman bayar Poketo. */
export async function buyPlan(fd: FormData) {
  const u = await requireUser("/harga");
  const rl = `order:${u.id}`;
  if (limited(rl, 10, 10 * 60e3)) redirect("/harga?err=" + encodeURIComponent("Terlalu banyak percobaan. Coba lagi nanti."));
  hit(rl, 10 * 60e3);
  const r = await createOrder(u, String(fd.get("plan") ?? ""));
  if ("error" in r) redirect("/harga?err=" + encodeURIComponent(r.error));
  redirect(r.paymentUrl);
}
