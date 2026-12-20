import { catalogRoute, type CatalogProps } from "@/components/CatalogRoute";

// /katalog?kategori=Drama%20Korea dan kategori lain yang punya path bersih dibalas 301 oleh src/proxy.ts.
const r = catalogRoute();

export async function generateMetadata(p: CatalogProps) { return r.generateMetadata(p); }
export default async function Page(p: CatalogProps) { return r.Page(p); }
