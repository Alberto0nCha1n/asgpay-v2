import "server-only";
// Best-effort sliding-window limiter, per function instance. For multi-region
// hard limits add a Vercel Firewall rate-limit rule on /api/wert/session.
const hits = new Map<string, number[]>();

export function rateLimit(key: string, max = Number(process.env.RATE_LIMIT_PER_MIN ?? 10), windowMs = 60_000) {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    hits.set(key, arr);
    return { ok: false as const, retryAfter: Math.ceil((windowMs - (now - arr[0])) / 1000) };
  }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return { ok: true as const };
}
