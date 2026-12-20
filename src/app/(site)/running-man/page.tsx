import { catalogRoute, type CatalogProps } from "@/components/CatalogRoute";

// Halaman kategori Running Man (path bersih, lib/category-url).
const r = catalogRoute("Running Man");

export async function generateMetadata(p: CatalogProps) { return r.generateMetadata(p); }
export default async function Page(p: CatalogProps) { return r.Page(p); }
