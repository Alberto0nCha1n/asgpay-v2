import QRCode from "qrcode";
import { baseUrl, buildFundingLink, clientIp } from "@/lib/links";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** SVG QR code of the funding-link URL built from the same params. */
export async function GET(req: Request) {
  const rl = rateLimit(`qr:${clientIp(req)}`, 60);
  if (!rl.ok) return new Response("Too many requests", { status: 429 });
  const sp = new URL(req.url).searchParams;
  const get = (k: string) => sp.get(k) ?? undefined;
  const r = buildFundingLink({ agentName: get("agentName"), toAddress: get("toAddress"), toAmount: get("toAmount"), toToken: get("toToken"), toChain: get("toChain") ?? get("network"), memo: get("memo"), mode: get("mode") }, baseUrl(req));
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  const svg = await QRCode.toString(r.url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" } });
}
