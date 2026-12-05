import type { NextConfig } from "next";

// Backend (FastAPI + Socket.IO) mà Next dev server proxy tới, để chỉ cần 1 tunnel ngrok (port 3000).
const BACKEND_ORIGIN = process.env.BACKEND_ORIGIN || "http://localhost:5000";

const API_ORIGIN = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const SOCKET_ORIGIN = process.env.NEXT_PUBLIC_SOCKET_URL || API_ORIGIN;
// LiveKit server URL (wss://...) when set; "wss:" otherwise so a voice room still connects.
const LIVEKIT_ORIGIN = process.env.NEXT_PUBLIC_LIVEKIT_URL || "wss:";

/**
 * Content Security Policy, reported (not enforced) first: a violation shows up
 * in DevTools and at the report endpoint without breaking a room. Switch to
 * `Content-Security-Policy` once a week of real use shows no report.
 * `unsafe-inline` for scripts stays until the app moves to nonces.
 */
const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://accounts.google.com blob:",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: data:",
  `connect-src 'self' ${API_ORIGIN} ${SOCKET_ORIGIN} ${LIVEKIT_ORIGIN} ws: wss: https://cdn.jsdelivr.net https://storage.googleapis.com https://accounts.google.com`,
  "frame-src 'self' https://accounts.google.com",
].join("; ");

const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=()" },
  { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY },
];

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image (.next/standalone/server.js).
  // `pnpm dev` is unaffected; `pnpm start` still works locally.
  output: "standalone",
  reactCompiler: true,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  experimental: {
    // The /backend rewrite proxy hangs up after 30 s by default; building an
    // interview plan (LLM calls) can take longer, and the room then closes the
    // new session as TECHNICAL_FAILURE.
    proxyTimeout: 180_000,
  },
  // Socket.IO gọi "/socket.io/?EIO=4..." — không để Next redirect bỏ dấu "/" cuối.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: "/backend/:path*", destination: `${BACKEND_ORIGIN}/:path*` },
      { source: "/socket.io/:path*", destination: `${BACKEND_ORIGIN}/socket.io/:path*` },
    ];
  },
  reactStrictMode: false, // Disable double-invoke in dev (Socket.IO join/leave noise)
  turbopack: {
    resolveAlias: {
      "proxy-from-env": "./src/lib/proxyFromEnvShim.ts",
    },
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      "proxy-from-env": require.resolve("./src/lib/proxyFromEnvShim.ts"),
    };
    return config;
  },
  async redirects() {
    return [
      {
        source: "/jobs/:id",
        destination: "/dashboard/jobs/:id",
        permanent: false,
      },
      {
        source: "/admin/job_descriptions",
        destination: "/admin/job-descriptions",
        permanent: false,
      },
      {
        source: "/admin/job_descriptions/:path*",
        destination: "/admin/job-descriptions/:path*",
        permanent: false,
      },
      {
        source: "/admin/job-description",
        destination: "/admin/job-descriptions",
        permanent: false,
      },
      {
        source: "/admin/job-description/:path*",
        destination: "/admin/job-descriptions/:path*",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
