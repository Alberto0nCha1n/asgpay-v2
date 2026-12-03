import "server-only";
import { guessAddressKind, sanitizeAgentName, validateAddressFor, validateAmount } from "./chains";
import { DEFAULT_ASSET, DEFAULT_NETWORK, getAsset, getNetwork, parseNetwork, type AssetId, type NetworkId } from "./assets";
import { assetLimits, cardOffered, wertEnv } from "./config";
import { MAX_LEN, tooLong } from "./input-limits";
import { blockedDestination } from "./destinations";
import { labelProblem } from "./labels";

export const VERIFY_NOTE =
  "Stateless link: the destination address and amount are in the URL. Anyone can create a link to any address, and agentName and memo are set by the link creator and are not verified, so the payer must verify the address belongs to the agent they intend to fund before paying.";

export function sanitizeMemo(raw: unknown) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 140);
}

export function baseUrl(req?: Request) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (req) return new URL(req.url).origin;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export type LinkInput = { agentName?: unknown; toAddress?: unknown; toAmount?: unknown; toToken?: unknown; toChain?: unknown; memo?: unknown; mode?: unknown };

export type ResolvedTarget = { network: NetworkId; asset: AssetId; address: string; assetFixed: boolean };

/**
 * Resolve network + asset + address from link params. Backward compatible:
 * no toChain → Base (or guessed from the address), no toToken → USDC (or the network's first asset).
 */
export function resolveTarget(input: { toAddress?: unknown; toToken?: unknown; toChain?: unknown }): { ok: true; target: ResolvedTarget } | { ok: false; error: string; stellar?: boolean } {
  if (tooLong(input.toAddress, MAX_LEN.address)) return { ok: false, error: `toAddress is too long (max ${MAX_LEN.address} characters).` };
  if (tooLong(input.toChain, MAX_LEN.network)) return { ok: false, error: "toChain is too long." };
  if (tooLong(input.toToken, MAX_LEN.asset)) return { ok: false, error: "toToken is too long." };
  const address = typeof input.toAddress === "string" ? input.toAddress : "";
  const chainRaw = typeof input.toChain === "string" && input.toChain.trim() ? input.toChain : "";
  let network: NetworkId;
  if (chainRaw) {
    const p = parseNetwork(chainRaw);
    if (p === "stellar") return { ok: false, stellar: true, error: "Stellar wallets are funded on fund.asgcard.dev." };
    if (!p) return { ok: false, error: `Unsupported network "${chainRaw.slice(0, 40)}". Supported: Base, Bitcoin, Ethereum, Arbitrum, Polygon, Solana.` };
    network = p;
  } else {
    const g = guessAddressKind(address);
    if (g === "stellar") return { ok: false, stellar: true, error: "Stellar wallets are funded on fund.asgcard.dev." };
    network = g === "bitcoin" ? "bitcoin" : g === "solana" ? "solana" : DEFAULT_NETWORK;
  }
  const net = getNetwork(network);
  const tokenRaw = typeof input.toToken === "string" && input.toToken.trim() ? input.toToken.trim().toUpperCase() : "";
  const assetFixed = Boolean(tokenRaw);
  const assetId = tokenRaw || (net.assets.some((a) => a.id === DEFAULT_ASSET) ? DEFAULT_ASSET : net.assets[0].id);
  const asset = getAsset(network, assetId);
  if (!asset) return { ok: false, error: `${assetId.slice(0, 12)} is not supported on ${net.name}. Supported on ${net.name}: ${net.assets.map((a) => a.id).join(", ")}.` };
  const addr = validateAddressFor(net.addressKind, address);
  if (!addr.ok) return { ok: false, error: net.addressKind === "evm" ? addr.error.replace("EVM address", `${net.name} address`) : addr.error };
  // Token contracts, burn addresses and system programs can never be a funding destination (M4).
  const blocked = blockedDestination(network, addr.address);
  if (blocked) return { ok: false, error: blocked };
  return { ok: true, target: { network, asset: asset.id, address: addr.address, assetFixed } };
}

export type LinkResult =
  | {
      ok: true;
      url: string;
      qrSvgUrl: string;
      agentName: string;
      toAddress: string;
      toAmount: number | null;
      toToken: AssetId;
      toChain: string;
      network: NetworkId;
      caip2: string;
      memo: string | null;
      mode: "sandbox" | "production";
      cardAvailable: boolean;
      assetChoice: "fixed" | "payer";
      availableAssets: AssetId[];
      expiresNote: string;
      verifyNote: string;
    }
  | { ok: false; error: string };

export function buildFundingLink(input: LinkInput, origin: string): LinkResult {
  // Over-long text is rejected (not silently truncated) so callers see what was refused.
  if (tooLong(input.agentName, MAX_LEN.agentName)) return { ok: false, error: `agentName is too long (max ${MAX_LEN.agentName} characters).` };
  if (tooLong(input.memo, MAX_LEN.memo)) return { ok: false, error: `memo is too long (max ${MAX_LEN.memo} characters).` };
  if (tooLong(input.toAmount, MAX_LEN.amount) || tooLong(input.mode, MAX_LEN.mode)) return { ok: false, error: "Invalid toAmount or mode." };
  // toToken "ANY" (or "*") lets the payer pick any supported asset on the link's network.
  const payerChoosesAsset = typeof input.toToken === "string" && ["ANY", "*"].includes(input.toToken.trim().toUpperCase());
  const r = resolveTarget({ toAddress: input.toAddress, toToken: payerChoosesAsset ? "" : input.toToken ?? "", toChain: input.toChain ?? "" });
  if (!r.ok) return { ok: false, error: r.stellar ? "Stellar is not supported by this API. Use fund.asgcard.dev for Stellar wallets." : r.error };
  const { network, asset, address } = r.target;
  const net = getNetwork(network);
  const assetDef = getAsset(network, asset)!;
  let amount: number | null = null;
  if (input.toAmount !== undefined && input.toAmount !== null && input.toAmount !== "") {
    const a = validateAmount(typeof input.toAmount === "number" || typeof input.toAmount === "string" ? input.toAmount : "x", assetLimits(assetDef));
    if (!a.ok) return { ok: false, error: a.error };
    amount = a.amount;
  }
  const agentName = sanitizeAgentName(typeof input.agentName === "string" ? input.agentName : "");
  const memo = sanitizeMemo(input.memo);
  // Labels are unverified: no brand impersonation (ASG Pay, Wert, Vercel) and no links (M4).
  const labelErr = labelProblem("agentName", agentName) ?? labelProblem("memo", memo);
  if (labelErr) return { ok: false, error: labelErr };
  const sandbox = input.mode === "sandbox";
  const env = wertEnv(sandbox ? "sandbox" : null);
  const qs = new URLSearchParams({ agentName, toAddress: address });
  if (amount !== null) qs.set("toAmount", String(amount));
  if (!payerChoosesAsset) qs.set("toToken", asset);
  qs.set("toChain", net.name);
  if (memo) qs.set("memo", memo);
  if (sandbox) qs.set("mode", "sandbox");
  return {
    ok: true,
    url: `${origin}/?${qs.toString()}`,
    qrSvgUrl: `${origin}/api/links/qr?${qs.toString()}`,
    agentName,
    toAddress: address,
    toAmount: amount,
    toToken: asset,
    toChain: net.name,
    network,
    caip2: net.caip2,
    memo: memo || null,
    mode: env,
    cardAvailable: cardOffered(network, asset, env),
    assetChoice: payerChoosesAsset ? "payer" : "fixed",
    availableAssets: net.assets.map((a) => a.id),
    expiresNote: "Links do not expire: they are stateless (no database). If no amount is set, the payer chooses it.",
    verifyNote: VERIFY_NOTE,
  };
}

export function clientIp(req: Request) {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
