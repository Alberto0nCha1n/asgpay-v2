import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { buildCsp, newNonce } from "./lib/csp";

// Non-HTML paths: API routes, the eve agent service, build assets. They don't get the page CSP.
const NON_PAGE = /^\/(?:api\/|eve\/|_eve_internal\/|_next\/static\/|_next\/image)|\.(?:svg|png|jpg|jpeg|webp|ico|txt|json|css|js|map)$/;

export function proxy(request: NextRequest) {
  const routerHost = process.env.VERCEL_URL;
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (process.env.__VERCEL_DEV_RUNNING === "1" && routerHost && forwardedHost !== routerHost) {
    const target = request.nextUrl.clone();
    target.protocol = "http:";
    target.host = routerHost;
    return NextResponse.redirect(target);
  }
  const isPrefetch = request.headers.has("next-router-prefetch") || request.headers.get("purpose") === "prefetch";
  if (NON_PAGE.test(request.nextUrl.pathname) || isPrefetch) return NextResponse.next();

  // Per-request nonce CSP for HTML pages (security review M7). Next.js reads the nonce from the request header.
  const nonce = newNonce();
  const csp = buildCsp(nonce, { dev: process.env.NODE_ENV === "development", wasm: true });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}
