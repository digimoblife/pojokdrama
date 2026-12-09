import { redirect } from "next/navigation";
import { ADMIN_PATH, getAdmin } from "@/lib/admin-auth";
import { login } from "../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  if (await getAdmin()) redirect(ADMIN_PATH);
  const sp = await searchParams;
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
      <form action={login} className="card" style={{ width: "100%", maxWidth: 380, display: "grid", gap: 14 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800 }}>Masuk admin</h1>
        <Flash err={first(sp.err)} />
        <label className="fr">Email
          <input className="fi" name="email" type="email" required autoComplete="username" autoFocus />
        </label>
        <label className="fr">Kata sandi
          <input className="fi" name="password" type="password" required autoComplete="current-password" />
        </label>
        <button className="btn pri lg" type="submit">Masuk</button>
      </form>
    </div>
  );
}
