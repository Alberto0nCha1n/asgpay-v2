import "server-only";
import { parseChain, sanitizeAgentName, validateAmount, validateEvmAddress } from "./chains";
import { limits, wertEnv } from "./config";

export const VERIFY_NOTE =
  "Stateless link: the destination address and amount are in the URL. Anyone can create a link to any address, so the payer must verify the address belongs to the agent they intend to fund before paying.";

export function sanitizeMemo(raw: unknown) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 140);
}

export function baseUrl(req?: Request) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (req) return new URL(req.url).origin;
  return "http://localhost:3000";
}

export type LinkInput = { agentName?: unknown; toAddress?: unknown; toAmount?: unknown; toToken?: unknown; toChain?: unknown; memo?: unknown; mode?: unknown };

export type LinkResult =
  | {
      ok: true;
      url: string;
      qrSvgUrl: string;
      agentName: string;
      toAddress: string;
      toAmount: number | null;
      toToken: "USDC";
      toChain: "Base";
      memo: string | null;
      mode: "sandbox" | "production";
      expiresNote: string;
      verifyNote: string;
    }
  | { ok: false; error: string };

export function buildFundingLink(input: LinkInput, origin: string): LinkResult {
  const chainRaw = typeof input.toChain === "string" && input.toChain ? input.toChain : "Base";
  if (parseChain(chainRaw) !== "base") return { ok: false, error: "Only toChain=Base is supported." };
  const token = typeof input.toToken === "string" && input.toToken ? input.toToken.toUpperCase() : "USDC";
  if (token !== "USDC") return { ok: false, error: "Only toToken=USDC is supported." };
  const addr = validateEvmAddress(typeof input.toAddress === "string" ? input.toAddress : "");
  if (!addr.ok) return { ok: false, error: addr.error };
  let amount: number | null = null;
  if (input.toAmount !== undefined && input.toAmount !== null && input.toAmount !== "") {
    const a = validateAmount(typeof input.toAmount === "number" || typeof input.toAmount === "string" ? input.toAmount : "x", limits());
    if (!a.ok) return { ok: false, error: a.error };
    amount = a.amount;
  }
  const agentName = sanitizeAgentName(typeof input.agentName === "string" ? input.agentName : "");
  const memo = sanitizeMemo(input.memo);
  const sandbox = input.mode === "sandbox";
  const qs = new URLSearchParams({ agentName, toAddress: addr.address });
  if (amount !== null) qs.set("toAmount", String(amount));
  qs.set("toToken", "USDC");
  qs.set("toChain", "Base");
  if (memo) qs.set("memo", memo);
  if (sandbox) qs.set("mode", "sandbox");
  return {
    ok: true,
    url: `${origin}/?${qs.toString()}`,
    qrSvgUrl: `${origin}/api/links/qr?${qs.toString()}`,
    agentName,
    toAddress: addr.address,
    toAmount: amount,
    toToken: "USDC",
    toChain: "Base",
    memo: memo || null,
    mode: wertEnv(sandbox ? "sandbox" : null),
    expiresNote: "Links do not expire: they are stateless (no database). If no amount is set, the payer chooses it.",
    verifyNote: VERIFY_NOTE,
  };
}

export function clientIp(req: Request) {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
