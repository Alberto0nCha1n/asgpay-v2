import "server-only";
import type { Limits } from "./chains";
import { NETWORKS, getAsset, getNetwork, type AssetDef, type NetworkId } from "./assets";

export type WertEnv = "sandbox" | "production";

export function wertEnv(mode?: string | null): WertEnv {
  // `mode=sandbox` on a link forces the sandbox, even on a production deployment.
  if (mode === "sandbox") return "sandbox";
  return process.env.WERT_ENV === "production" ? "production" : "sandbox";
}

/** When true, production BTC links can open Wert card checkout. Off by default: Wert currently rejects BTC/bitcoin ("commodity-network pair is disabled"). Set WERT_BTC_ENABLED=true to re-enable. */
export function wertBtcEnabled(): boolean {
  const v = (process.env.WERT_BTC_ENABLED ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

function isBtc(network: NetworkId, assetId: string) {
  return network === "bitcoin" || assetId.toUpperCase() === "BTC";
}

export function limits(): Limits {
  const min = Number(process.env.FUND_MIN_USD ?? 10);
  const max = Number(process.env.FUND_MAX_USD ?? 2000);
  return { min: Number.isFinite(min) && min > 0 ? min : 10, max: Number.isFinite(max) && max >= min ? max : 2000 };
}

/**
 * Production Wert credentials may only be used on a production deployment. On Vercel previews (VERCEL_ENV=preview)
 * or `vercel dev` (development) the production key is never read, even if WERT_ENV=production leaks into that
 * environment. Off Vercel (VERCEL_ENV unset, e.g. local `next start`) WERT_ENV alone decides.
 */
function productionWertAllowed(): boolean {
  const v = process.env.VERCEL_ENV;
  return !v || v === "production";
}

/**
 * Wert credentials for one environment. There is NO fallback between environments (security review M2):
 * sandbox reads only WERT_SANDBOX_PARTNER_ID / WERT_SANDBOX_API_KEY, production reads only WERT_PARTNER_ID /
 * WERT_API_KEY. Missing credentials mean `configured: false` (card checkout is refused), never the other key.
 */
export function wertConfig(mode?: string | null) {
  const env = wertEnv(mode);
  const prodAllowed = env === "production" && productionWertAllowed();
  const partnerId = (env === "sandbox" ? process.env.WERT_SANDBOX_PARTNER_ID : prodAllowed ? process.env.WERT_PARTNER_ID : undefined)?.trim();
  const apiKey = (env === "sandbox" ? process.env.WERT_SANDBOX_API_KEY : prodAllowed ? process.env.WERT_API_KEY : undefined)?.trim();
  return {
    env,
    configured: Boolean(partnerId && apiKey),
    partnerId: partnerId ?? "",
    apiKey: apiKey ?? "",
    apiUrl: env === "production" ? "https://partner.wert.io/api/external/hpp/create-session" : "https://partner-sandbox.wert.io/api/external/hpp/create-session",
    widgetOrigin: env === "production" ? "https://widget.wert.io" : "https://sandbox.wert.io",
    // Sandbox has no USDC on Base; it uses Wert's Test Token on Base Sepolia.
    commodity: env === "production" ? "USDC" : "TT",
    network: env === "production" ? "base" : "base_sepolia",
  };
}

/** Amount bounds for one asset. Wert's per-asset card minimum (e.g. $30 for BTC) only applies when card checkout is offered. */
export function assetLimits(asset: AssetDef | null): Limits {
  const l = limits();
  // $30 BTC card minimum only when card checkout is actually offered.
  const applyCardMin = Boolean(asset?.wertMinUsd) && (asset!.id !== "BTC" || wertBtcEnabled());
  const min = Math.max(l.min, applyCardMin ? (asset?.wertMinUsd ?? 0) : 0);
  return { min, max: Math.max(min, l.max) };
}

/** Wert commodity/network codes for a pair (whether or not we currently offer the button). */
export function wertTarget(network: NetworkId, assetId: string, env: WertEnv) {
  const asset = getAsset(network, assetId);
  if (!asset) return null;
  const code = env === "production" ? asset.wert : asset.wertSandbox;
  if (!code) return null;
  return { ...code, networkName: getNetwork(network).name, asset };
}

/**
 * Production card checkout is offered only for pairs verified end-to-end (`wertProductionVerified`, today USDC on
 * Base) plus pairs Alberto enables after verifying them: WERT_PRODUCTION_PAIRS="ethereum:USDC,base:ETH"
 * (network id : asset), and BTC via WERT_BTC_ENABLED. Security review L7: never claim more than was verified.
 */
export function productionCardEnabled(network: NetworkId, assetId: string): boolean {
  const asset = getAsset(network, assetId);
  if (!asset) return false;
  if (isBtc(network, asset.id)) return wertBtcEnabled();
  if (asset.wertProductionVerified) return true;
  const extra = (process.env.WERT_PRODUCTION_PAIRS ?? "").split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  return extra.includes(`${network}:${asset.id.toLowerCase()}`);
}

/** Whether the funding page should offer a card button for this pair in this environment. */
export function cardOffered(network: NetworkId, assetId: string, env: WertEnv): boolean {
  if (isBtc(network, assetId) && !wertBtcEnabled()) return false;
  if (env === "production" && !productionCardEnabled(network, assetId)) return false;
  return wertTarget(network, assetId, env) !== null;
}

/** "USDC on Base" style list of pairs with production card checkout (for docs and tool descriptions). */
export function productionCardPairsText(): string {
  const pairs = NETWORKS.flatMap((n) => n.assets.filter((a) => productionCardEnabled(n.id, a.id)).map((a) => `${a.id} on ${n.name}`));
  return pairs.length ? pairs.join(", ") : "none";
}

/** One sentence on how non-BTC coins can be paid, matching what the code offers. */
export function cardFundingCopy(): string {
  return `Card checkout (Wert) is available for ${productionCardPairsText()}; every coin can be paid by a direct crypto transfer.`;
}

export function btcCardComingSoon(network?: NetworkId | string | null, assetId?: string | null): boolean {
  if (wertBtcEnabled()) return false;
  return network === "bitcoin" || (assetId ?? "").toUpperCase() === "BTC";
}

export function btcFundingCopy(): string {
  return wertBtcEnabled()
    ? "Bitcoin can be funded by card (Wert, $30 minimum) or a direct BTC transfer."
    : "Bitcoin is funded by a direct BTC transfer (QR or BIP-21) for now; card checkout for BTC is coming soon.";
}
