import { NextResponse, type NextRequest } from "next/server";
import { validateAmount, validateEvmAddress } from "@/lib/chains";
import { limits, wertConfig } from "@/lib/config";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
}

export async function POST(req: NextRequest) {
  // Same-origin only: browsers always send Origin on cross-site POSTs.
  const origin = req.headers.get("origin");
  if (origin) {
    let host = "";
    try { host = new URL(origin).host; } catch {}
    if (host !== req.headers.get("host")) return json({ error: "Cross-origin request rejected." }, 403);
  }

  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const rl = rateLimit(`session:${ip}`);
  if (!rl.ok) return json({ error: "Too many requests. Try again shortly." }, 429, { "Retry-After": String(rl.retryAfter) });

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 2048) return json({ error: "Request too large." }, 413);
  let body: { toAddress?: unknown; toAmount?: unknown; toToken?: unknown; toChain?: unknown; mode?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const addr = validateEvmAddress(typeof body.toAddress === "string" ? body.toAddress : "");
  if (!addr.ok) return json({ error: addr.error }, 400);
  const amt = validateAmount(typeof body.toAmount === "string" || typeof body.toAmount === "number" ? body.toAmount : "", limits());
  if (!amt.ok) return json({ error: amt.error }, 400);
  if (body.toToken !== undefined && String(body.toToken).toUpperCase() !== "USDC") return json({ error: "Only USDC on Base is supported." }, 400);

  const cfg = wertConfig(body.mode === "sandbox" ? "sandbox" : null);
  if (!cfg.configured) return json({ error: "Card payments are not configured on this deployment." }, 503);

  let res: Response;
  try {
    res = await fetch(cfg.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": cfg.apiKey },
      body: JSON.stringify({
        flow_type: "simple_full_restrict",
        wallet_address: addr.address,
        currency: "USD",
        commodity: cfg.commodity,
        network: cfg.network,
        currency_amount: amt.amount,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    return json({ error: "Could not reach Wert. Try again." }, 502);
  }
  const text = await res.text();
  let data: { sessionId?: string; requestId?: string; message?: string } = {};
  try {
    data = JSON.parse(text);
  } catch {}
  if (!res.ok || !data.sessionId) {
    // Wert's error message is safe to relay (never contains our key).
    console.warn("wert create-session failed", res.status, data.message ?? text.slice(0, 200));
    return json({ error: `Wert rejected the request (${res.status})${data.message ? `: ${data.message}` : ""}` }, 502);
  }
  return json({
    sessionId: data.sessionId,
    requestId: data.requestId,
    partnerId: cfg.partnerId,
    origin: cfg.widgetOrigin,
    env: cfg.env,
    commodity: cfg.commodity,
    network: cfg.network,
  });
}

export function GET() {
  return json({ error: "Method not allowed." }, 405, { Allow: "POST" });
}
