import { NextResponse } from "next/server";
import { limits, wertConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const c = wertConfig(new URL(req.url).searchParams.get("mode"));
  return NextResponse.json(
    { ok: true, wertEnv: c.env, cardConfigured: c.configured, asset: `${c.commodity} on ${c.network}`, limits: limits() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
