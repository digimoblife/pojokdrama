"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AGE_COOKIE, safeNext } from "@/lib/age";

export async function confirmAge(fd: FormData) {
  (await cookies()).set(AGE_COOKIE, "1", {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 365 * 86400,
  });
  redirect(safeNext(fd.get("next")));
}
