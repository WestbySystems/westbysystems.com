import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Files the API routes read at run time, so the deploy includes them.
  outputFileTracingIncludes: {
    "/admin/map": ["./admin-pages/*"],
  },
};

export default nextConfig;
