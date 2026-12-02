import { supportedSummary } from "@/lib/assets";
import { limits, productionCardEnabled, wertConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

/** Networks and coins that funding links support, and whether card checkout is available in each Wert environment. */
export function GET() {
  const l = limits();
  return Response.json(
    { defaultNetwork: "base", defaultAsset: "USDC", amountUsd: l, cardEnvironment: wertConfig(null).env, networks: supportedSummary({ cardInProduction: productionCardEnabled }), source: "https://docs.wert.io/docs/supported-coins-and-blockchains" },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } },
  );
}
