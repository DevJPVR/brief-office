import type { NextConfig } from "next";
import path from "node:path";

const isProduction = process.env.NODE_ENV === "production";

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "style-src 'self' 'unsafe-inline'",
      // The 3D model decoders need WebAssembly; only Next.js dev mode needs eval.
      `script-src 'self' 'unsafe-inline' blob: ${isProduction ? "'wasm-unsafe-eval'" : "'unsafe-eval'"}`,
      // The office downloads its lighting preset, name plate fonts and model decoder.
      "connect-src 'self' data: blob: https://raw.githack.com https://raw.githubusercontent.com https://cdn.jsdelivr.net https://www.gstatic.com",
      "worker-src 'self' blob:",
      "object-src 'none'",
    ].join("; "),
  },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const repositoryRoot = path.resolve(__dirname, "../..");

const nextConfig: NextConfig = {
  // Its double mount in development makes the 3D canvas throw away its drawing context.
  reactStrictMode: false,
  // The 3D office is shared with the main app in ../../src.
  turbopack: { root: repositoryRoot },
  outputFileTracingRoot: repositoryRoot,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
