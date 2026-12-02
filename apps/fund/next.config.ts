import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

// The spend-policy check loads only @asgcard/pay's CommonJS PolicyEngine by path (see lib/policy.ts),
// so make sure those files ship with the serverless functions.
const ASGCARD_PAY_FILES = [
  "./node_modules/@asgcard/pay/package.json",
  "./node_modules/@asgcard/pay/dist/cjs/index.js",
  "./node_modules/@asgcard/pay/dist/cjs/policy.js",
  "./node_modules/@asgcard/pay/dist/cjs/logger.js",
];

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@asgcard/pay"],
  outputFileTracingIncludes: { "/api/**/*": ASGCARD_PAY_FILES, "/policy": ASGCARD_PAY_FILES },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
export default config;
