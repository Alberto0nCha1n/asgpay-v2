import type { NextConfig } from "next";
import { API_CSP, permissionsPolicy } from "./lib/csp";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // camera/microphone/payment only for the Wert widget iframe (KYC + card); everything else off.
  { key: "Permissions-Policy", value: permissionsPolicy() },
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
    // HTML pages get a per-request nonce CSP from proxy.ts; non-HTML endpoints get a static deny-all CSP.
    const apiCsp = [{ key: "Content-Security-Policy", value: API_CSP }];
    return [
      { source: "/:path*", headers: securityHeaders },
      ...["/api/:path*", "/llms.txt", "/agents.md", "/openapi.json"].map((source) => ({ source, headers: apiCsp })),
    ];
  },
};
export default config;
