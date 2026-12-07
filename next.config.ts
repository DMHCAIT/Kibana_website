import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// Rebuild trigger: Image cache update
const nextConfig = (phase: string): NextConfig => ({
  distDir:
    phase === PHASE_DEVELOPMENT_SERVER || process.env.VERCEL === "1" ? ".next" : ".next-build",
  reactStrictMode: true,
  compress: true,
  serverExternalPackages: ["sharp"],
  outputFileTracingIncludes: {
    "/api/admin/orders/*/invoice": [
      "./public/poppins/Poppins-Regular.ttf",
      "./public/poppins/Poppins-SemiBold.ttf",
    ],
  },
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75, 95, 100],
    deviceSizes: [375, 640, 768, 1024, 1280, 1536, 1920, 2048, 2560, 3840],
    imageSizes: [64, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30, // 30 days
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "placehold.co" },
      // Supabase Storage - explicit domain
      { protocol: "https", hostname: "opkgstmsfyjzbympczwd.supabase.co" },
    ],
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
});

export default nextConfig;
