import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: false,
  partialPrefetching: false,
  // Impor katalog admin menerima berkas hingga 8 MB (bawaan server action hanya 1 MB).
  // Batas nginx (client_max_body_size) di deploy/nginx/site.conf harus sedikit di atas ini.
  experimental: { serverActions: { bodySizeLimit: "9mb" } },
  async redirects() {
    return [{ source: "/info/hakcipta", destination: "/info/dmca", permanent: true }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
