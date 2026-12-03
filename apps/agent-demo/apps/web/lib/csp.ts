// Content-Security-Policy for HTML pages (security review M7). Nonce-based: Next.js reads the nonce from the
// request's Content-Security-Policy header (set in proxy.ts) and adds it to its own scripts; 'strict-dynamic'
// lets those scripts load the app's chunks. The demo opens the Wert sandbox widget (iframe from sandbox.wert.io);
// 'wasm-unsafe-eval' is allowed for the chat's syntax highlighter (shiki). Kept in sync with apps/fund/lib/csp.ts.

/** Origins allowed to be framed by the page (Wert widget, production and sandbox). */
export const WERT_FRAME_ORIGINS = ["https://widget.wert.io", "https://sandbox.wert.io"] as const;

export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function buildCsp(nonce: string, opts: { dev?: boolean; frameSrc?: readonly string[]; wasm?: boolean } = {}): string {
  const dev = opts.dev === true;
  const frameSrc = opts.frameSrc ?? WERT_FRAME_ORIGINS;
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-eval' only in `next dev` (React's dev tooling needs it); never in a build.
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : opts.wasm ? ["'wasm-unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'", "data:"],
    "media-src": ["'self'"],
    "connect-src": ["'self'", ...(dev ? ["ws:", "wss:"] : [])],
    "frame-src": frameSrc.length ? [...frameSrc] : ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (!dev) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/** CSP for non-HTML responses (API JSON, llms.txt, agents.md, OpenAPI, QR SVG): nothing may run or frame them. */
export const API_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** Permissions-Policy: camera/microphone/payment only for the Wert widget (KYC selfie, card payment). */
export function permissionsPolicy(frameOrigins: readonly string[] = WERT_FRAME_ORIGINS): string {
  const allow = frameOrigins.length ? `(self ${frameOrigins.map((o) => `"${o}"`).join(" ")})` : "()";
  return `camera=${allow}, microphone=${allow}, payment=${allow}, geolocation=(), usb=(), browsing-topics=()`;
}
