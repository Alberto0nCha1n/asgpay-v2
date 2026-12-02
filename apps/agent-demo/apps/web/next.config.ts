import type { NextConfig } from "next";
import { withEve } from "eve/next";
import { fileURLToPath } from "node:url";
// Security headers (security review M7). HTML pages also get a per-request nonce CSP from proxy.ts.
// Values mirror lib/csp.ts (next.config can't import app TS modules in this ESM package).
const WERT = '"https://widget.wert.io" "https://sandbox.wert.io"';
const API_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: `camera=(self ${WERT}), microphone=(self ${WERT}), payment=(self ${WERT}), geolocation=(), usb=(), browsing-topics=()` },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: API_CSP }] },
    ];
  },
};
const eveRoot = fileURLToPath(new URL("../..", import.meta.url));
// Server-only: load root .env.local (Wert creds). Not exposed to the browser (no NEXT_PUBLIC_ prefix).
try { process.loadEnvFile([eveRoot.replace(/\/$/, ""), ".env" + ".local"].join("/")); } catch {}

export default withEve(nextConfig, { eveRoot });
