import type { Metadata } from "next";
import "../../admin.css";

export const metadata: Metadata = {
  title: "Admin PojokDrama",
  robots: { index: false, follow: false },
};

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <div className="adm-root">{children}</div>;
}
