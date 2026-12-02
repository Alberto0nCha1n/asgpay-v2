import "server-only";
import type { Limits } from "./chains";
import { getAsset, getNetwork, type AssetDef, type NetworkId } from "./assets";

export type WertEnv = "sandbox" | "production";

export function wertEnv(mode?: string | null): WertEnv {
  // `mode=sandbox` on a link forces the sandbox, even on a production deployment.
  if (mode === "sandbox") return "sandbox";
  return process.env.WERT_ENV === "production" ? "production" : "sandbox";
}

export function limits(): Limits {
  const min = Number(process.env.FUND_MIN_USD ?? 10);
  const max = Number(process.env.FUND_MAX_USD ?? 2000);
  return { min: Number.isFinite(min) && min > 0 ? min : 10, max: Number.isFinite(max) && max >= min ? max : 2000 };
}

export function wertConfig(mode?: string | null) {
  const env = wertEnv(mode);
  const prodEnv = process.env.WERT_ENV === "production";
  // On a production deployment the sandbox uses its own vars and never falls back to the production key.
  const partnerId = (env === "sandbox" && prodEnv ? process.env.WERT_SANDBOX_PARTNER_ID : env === "sandbox" ? process.env.WERT_SANDBOX_PARTNER_ID ?? process.env.WERT_PARTNER_ID : process.env.WERT_PARTNER_ID)?.trim();
  const apiKey = (env === "sandbox" && prodEnv ? process.env.WERT_SANDBOX_API_KEY : env === "sandbox" ? process.env.WERT_SANDBOX_API_KEY ?? process.env.WERT_API_KEY : process.env.WERT_API_KEY)?.trim();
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

/** Amount bounds for one asset: the app bounds, raised to Wert's per-asset card minimum (e.g. $30 for BTC). */
export function assetLimits(asset: AssetDef | null): Limits {
  const l = limits();
  const min = Math.max(l.min, asset?.wertMinUsd ?? 0);
  return { min, max: Math.max(min, l.max) };
}

/** Wert commodity/network for a funding target in the given environment, or null if the card on-ramp can't serve it. */
export function wertTarget(network: NetworkId, assetId: string, env: WertEnv) {
  const asset = getAsset(network, assetId);
  if (!asset) return null;
  const code = env === "production" ? asset.wert : asset.wertSandbox;
  if (!code) return null;
  return { ...code, networkName: getNetwork(network).name, asset };
}
