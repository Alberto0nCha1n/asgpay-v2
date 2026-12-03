import "server-only";
// Request guards for POST /api/wert/session (security review M1, L3).

/**
 * Same-origin check with a REQUIRED Origin header. Browsers send Origin on every fetch POST, so the funding page
 * always passes; a script that omits Origin (or sends "null", e.g. from a sandboxed iframe or file://) is rejected.
 * This is a CSRF/abuse filter, not authentication: a determined script can forge Origin, which is why the route is
 * also rate limited (Vercel Firewall) and ready for bot protection (botCheck).
 */
export function sameOriginCheck(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  // On Vercel, deployments are HTTPS only.
  if (process.env.VERCEL_ENV && u.protocol !== "https:") return false;
  const host = req.headers.get("host");
  if (!host || u.host !== host) return false;
  // Fetch metadata, when present, must agree.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  return true;
}

/**
 * Bot-protection hook. Returns true (allow) until Vercel BotID is installed and enabled for this route; then replace
 * the body with `const { isBot } = await checkBotId(); return !isBot;` (see docs/security/wert.md for the full setup).
 */
export async function botCheck(_req: Request): Promise<boolean> {
  return true;
}

/** Generic, client-safe message for a failed Wert session. Wert's own text is logged on the server only. */
export function wertErrorMessage(detail: string | undefined | null): string {
  if (detail && /commodity|network|pair|disabled|not supported/i.test(detail)) return "Card checkout is not available for this coin right now. Use a crypto transfer instead.";
  return "Card checkout is temporarily unavailable. Try again later or use a crypto transfer.";
}
