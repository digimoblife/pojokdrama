import { catalogRoute, type CatalogProps } from "@/components/CatalogRoute";

// Halaman kategori Drama Thailand (path bersih, lib/category-url).
const r = catalogRoute("Drama Thailand");

export async function generateMetadata(p: CatalogProps) { return r.generateMetadata(p); }
export default async function Page(p: CatalogProps) { return r.Page(p); }
