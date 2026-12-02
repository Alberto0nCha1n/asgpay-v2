import { NextResponse, type NextRequest } from "next/server";
import { validateAmount } from "@/lib/chains";
import { botCheck, sameOriginCheck, wertErrorMessage } from "@/lib/wert-guard";
import { getAsset } from "@/lib/assets";
import { assetLimits, btcCardComingSoon, cardOffered, wertConfig, wertTarget } from "@/lib/config";
import { resolveTarget } from "@/lib/links";
import { rateLimit } from "@/lib/rate-limit";
import { readJsonObject } from "@/lib/http";
import { MAX_BODY } from "@/lib/input-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
}

export async function POST(req: NextRequest) {
  // Same-origin only, and Origin is REQUIRED (security review M1): scripts that omit it are rejected too.
  if (!sameOriginCheck(req)) return json({ error: "Request rejected." }, 403);
  // Bot protection hook (no-op until Vercel BotID is enabled; see docs/security/wert.md).
  if (!(await botCheck(req))) return json({ error: "Request rejected." }, 403);

  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const rl = rateLimit(`session:${ip}`);
  if (!rl.ok) return json({ error: "Too many requests. Try again shortly." }, 429, { "Retry-After": String(rl.retryAfter) });

  const b = await readJsonObject(req, MAX_BODY.wertSession);
  if (!b.ok) return json({ error: b.error }, b.status);
  const body = b.body as { toAddress?: unknown; toAmount?: unknown; toToken?: unknown; toChain?: unknown; mode?: unknown };

  const t = resolveTarget({ toAddress: body.toAddress, toToken: body.toToken ?? "", toChain: body.toChain ?? "" });
  if (!t.ok) return json({ error: t.error }, 400);
  const { network, asset, address } = t.target;
  const amt = validateAmount(typeof body.toAmount === "string" || typeof body.toAmount === "number" ? body.toAmount : "", assetLimits(getAsset(network, asset)));
  if (!amt.ok) return json({ error: amt.error }, 400);

  const cfg = wertConfig(body.mode === "sandbox" ? "sandbox" : null);
  if (btcCardComingSoon(network, asset)) {
    return json({ error: "Card checkout for BTC is coming soon. Fund this wallet with a direct BTC transfer (QR or BIP-21) instead." }, 400);
  }
  const target = wertTarget(network, asset, cfg.env);
  if (!target || !cardOffered(network, asset, cfg.env)) {
    return json({ error: cfg.env === "sandbox" ? `Wert's sandbox has no ${asset} on ${network}, so there is no test card checkout for it.` : `Card checkout is not available for ${asset} on ${network}. Use a crypto transfer instead.` }, 400);
  }
  if (!cfg.configured) return json({ error: "Card payments are not configured on this deployment." }, 503);

  let res: Response;
  try {
    res = await fetch(cfg.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": cfg.apiKey },
      body: JSON.stringify({
        flow_type: "simple_full_restrict",
        wallet_address: address,
        currency: "USD",
        commodity: target.commodity,
        network: target.network,
        currency_amount: amt.amount,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    return json({ error: "Could not reach Wert. Try again." }, 502);
  }
  const text = await res.text();
  let data: { sessionId?: string; requestId?: string; message?: string; errors?: { field?: string; message?: string }[] } = {};
  try {
    data = JSON.parse(text);
  } catch {}
  if (!res.ok || !data.sessionId) {
    // Details (partner configuration, Wert's wording) stay in the server log; the client gets a generic message (L3).
    const fromErrors = [...new Set((data.errors ?? []).map((e) => e.message).filter(Boolean) as string[])].join("; ");
    const detail = data.message || fromErrors;
    console.warn("wert create-session failed", res.status, (detail || text).slice(0, 200));
    return json({ error: wertErrorMessage(detail) }, 502);
  }
  return json({
    sessionId: data.sessionId,
    requestId: data.requestId,
    partnerId: cfg.partnerId,
    origin: cfg.widgetOrigin,
    env: cfg.env,
    commodity: target.commodity,
    network: target.network,
  });
}

export function GET() {
  return json({ error: "Method not allowed." }, 405, { Allow: "POST" });
}
