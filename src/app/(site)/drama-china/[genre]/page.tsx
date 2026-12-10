import { countryHubRoute } from "@/components/CountryHubRoute";

const r = countryHubRoute("drama-china");
export const generateStaticParams = r.generateStaticParams;
export const generateMetadata = r.generateMetadata;
export const dynamicParams = false;
export default r.Page;
