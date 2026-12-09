import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { AdminShell } from "@/components/admin/AdminShell";
import { logout } from "../actions";
import { countProblemSources } from "@/lib/admin-data";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const problems = await countProblemSources();
  return <AdminShell base={ADMIN_PATH} name={admin.name} problems={problems} logout={logout}>{children}</AdminShell>;
}
