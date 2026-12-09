import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { AdminShell } from "@/components/admin/AdminShell";
import { logout } from "../actions";
import { countProblemSources } from "@/lib/admin-data";
import { countAdminUnread } from "@/lib/tickets";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const [problems, tickets] = await Promise.all([countProblemSources(), countAdminUnread()]);
  return <AdminShell base={ADMIN_PATH} name={admin.name} problems={problems} tickets={tickets} logout={logout}>{children}</AdminShell>;
}
