import { notFound } from "next/navigation";

/* Tangkap semua URL di bawah /dashboard/admin yang tidak punya rute, supaya 404-nya memakai tampilan admin
   (not-found.tsx di sebelah), bukan 404 situs publik. Status tetap 404 asli. */
export default function AdminUnknown() {
  notFound();
}
