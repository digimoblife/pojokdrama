import { catalogRoute, type CatalogProps } from "@/components/CatalogRoute";

// Halaman kategori Drama China (path bersih, lib/category-url).
const r = catalogRoute("Drama China");

export async function generateMetadata(p: CatalogProps) { return r.generateMetadata(p); }
export default async function Page(p: CatalogProps) { return r.Page(p); }
