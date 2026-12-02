import { NextResponse } from "next/server";
import { baseUrl, buildFundingLink, clientIp, type LinkInput } from "@/lib/links";
import { rateLimit } from "@/lib/rate-limit";
import { readJsonObject } from "@/lib/http";
import { MAX_BODY } from "@/lib/input-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public, unauthenticated, no secrets: CORS open so browser-based agents can call it.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store" };

function respond(req: Request, input: LinkInput) {
  const rl = rateLimit(`links:${clientIp(req)}`, Number(process.env.LINKS_RATE_LIMIT_PER_MIN ?? 30));
  if (!rl.ok) return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: { ...CORS, "Retry-After": String(rl.retryAfter) } });
  const r = buildFundingLink(input, baseUrl(req));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400, headers: CORS });
  const { ok: _ok, ...body } = r;
  return NextResponse.json(body, { headers: CORS });
}

export async function POST(req: Request) {
  const b = await readJsonObject(req, MAX_BODY.links);
  if (!b.ok) return NextResponse.json({ error: b.error }, { status: b.status, headers: CORS });
  return respond(req, b.body as LinkInput);
}

export function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const get = (k: string) => sp.get(k) ?? undefined;
  return respond(req, { agentName: get("agentName"), toAddress: get("toAddress"), toAmount: get("toAmount"), toToken: get("toToken"), toChain: get("toChain") ?? get("network"), memo: get("memo"), mode: get("mode") });
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
