import { countryHubRoute } from "@/components/CountryHubRoute";

type Props = Parameters<ReturnType<typeof countryHubRoute>["Page"]>[0];
const r = countryHubRoute("drama-china");

// Slug di luar COUNTRY_HUBS dibalas 404 asli oleh src/proxy.ts (notFound() di halaman yang streaming hanya 200 + noindex).
export function generateStaticParams() { return r.generateStaticParams(); }
export const dynamicParams = false;
export async function generateMetadata(p: Props) { return r.generateMetadata(p); }
export default async function Page(p: Props) { return r.Page(p); }
