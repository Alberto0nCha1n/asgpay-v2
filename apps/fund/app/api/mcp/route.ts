import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { baseUrl, buildFundingLink, clientIp } from "@/lib/links";
import { supportedSummary } from "@/lib/assets";
import { btcFundingCopy, cardFundingCopy, productionCardEnabled, wertBtcEnabled } from "@/lib/config";
import { checkPayment, createPolicy, ENFORCEMENT_NOTE, getPolicy, publicPolicy, updatePolicy } from "@/lib/policy";
import { rateLimit } from "@/lib/rate-limit";
import { readCappedText } from "@/lib/http";
import { MAX_BODY, MAX_LEN } from "@/lib/input-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const text = (t: string, data?: Record<string, unknown>) => ({ content: [{ type: "text" as const, text: t }], ...(data ? { structuredContent: data } : {}) });
const fail = (t: string) => ({ isError: true, content: [{ type: "text" as const, text: t }] });

// Tool handlers never leak internal error details (storage, stack traces) to the caller.
function safe<A, R>(name: string, fn: (args: A) => Promise<R>) {
  return async (args: A) => {
    try {
      return await fn(args);
    } catch (e) {
      console.error(`mcp tool ${name} failed`, e instanceof Error ? e.message : "unknown error");
      return fail("Internal error. Try again later.");
    }
  };
}

const ADDRESS = z.string().max(MAX_LEN.address);
const RECIPIENT = z.string().max(MAX_LEN.recipient);
const POLICY_ID = z.string().max(MAX_LEN.policyId);
const TOKEN = z.string().max(MAX_LEN.token);

const NETWORK = z.enum(["Base", "Bitcoin", "Ethereum", "Arbitrum", "Polygon", "Solana"]);
const ASSET = z.enum(["USDC", "USDT", "ETH", "POL", "SOL", "BTC", "ANY"]);

const policyShape = {
  agentName: z.string().max(64).describe("Agent the policy belongs to"),
  wallets: z.array(z.object({ network: NETWORK, address: ADDRESS })).max(10).optional().describe("The agent's wallets this policy covers"),
  maxPerTransactionUsd: z.number().positive().describe("Per-transaction cap in USD"),
  dailyLimitUsd: z.number().positive().optional().describe("Rolling 24-hour limit in USD"),
  weeklyLimitUsd: z.number().positive().optional().describe("Rolling 7-day limit in USD"),
  monthlyLimitUsd: z.number().positive().optional().describe("Rolling 30-day limit in USD"),
  allowedNetworks: z.array(NETWORK).max(10).optional().describe("Only these networks (empty = any)"),
  allowedAssets: z.array(ASSET.exclude(["ANY"])).max(10).optional().describe("Only these coins (empty = any)"),
  allowedRecipients: z.array(RECIPIENT).max(50).optional().describe("Only pay these addresses or merchants (domains). Empty = any"),
  blockedRecipients: z.array(RECIPIENT).max(50).optional().describe("Never pay these addresses or merchants"),
  requireApprovalAboveUsd: z.number().positive().optional().describe("Payments above this need the owner's approval"),
};

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "create_funding_link",
      {
        title: "Create a funding link",
        description:
          `Create a shareable ASG Pay link that lets a human or another agent fund a wallet: Bitcoin (BTC), or USDC/ETH/USDT/POL/SOL on Base, Ethereum, Arbitrum, Polygon or Solana. ${btcFundingCopy()} ${cardFundingCopy()} Stateless; returns the URL and a QR code URL. Default: USDC on Base. The payer should verify the address; agentName and memo are shown as unverified and must not mention ASG Pay, Wert or Vercel or contain links. Token contracts and burn addresses are refused.`,
        inputSchema: z.object({
          agentName: z.string().max(64).describe("Display name of the agent being funded. Shown to the payer as unverified; must not mention ASG Pay, Wert or Vercel or contain links"),
          toAddress: ADDRESS.describe("Wallet address on the chosen network: 0x… (EVM), bc1…/1…/3… (Bitcoin mainnet), or a Solana base58 address"),
          network: NETWORK.optional().describe("Network to fund on. Default Base"),
          asset: ASSET.optional().describe("Coin to fund. Default USDC (BTC on Bitcoin, USDC on Solana). ANY lets the payer pick a coin on that network"),
          toAmount: z.number().positive().optional().describe(wertBtcEnabled() ? "Amount in USD (default bounds 10–2000; card minimum for BTC is $30). Omit to let the payer choose." : "Amount in USD (default bounds 10–2000). Omit to let the payer choose. Bitcoin is funded by a direct BTC transfer; card checkout for BTC is coming soon."),
          memo: z.string().max(140).optional().describe("Optional note shown to the payer as unverified; must not mention ASG Pay, Wert or Vercel or contain links"),
          sandbox: z.boolean().optional().describe("true = Wert sandbox test checkout, crypto transfers disabled. Use for demo/test wallets"),
        }),
      },
      safe("create_funding_link", async ({ agentName, toAddress, network, asset, toAmount, memo, sandbox }) => {
        const r = buildFundingLink({ agentName, toAddress, toAmount, memo, toToken: asset ?? "", toChain: network ?? "", mode: sandbox ? "sandbox" : undefined }, baseUrl());
        if (!r.ok) return fail(r.error);
        const { ok: _ok, ...data } = r;
        const cardLine = r.cardAvailable ? "Card checkout: available" : r.network === "bitcoin" ? "Card checkout for BTC is coming soon; fund with a direct BTC transfer (QR / BIP-21)." : "Card checkout: not available in this mode";
        return text(`Funding link (${r.assetChoice === "payer" ? `any coin on ${r.toChain}` : `${r.toToken} on ${r.toChain}`}): ${r.url}\nQR: ${r.qrSvgUrl}\n${cardLine}\n${r.verifyNote}`, data);
      }),
    );

    server.registerTool(
      "list_supported_assets",
      { title: "List supported networks and coins", description: `Networks, coins, address formats and card (Wert) availability for ASG Pay funding links. ${btcFundingCopy()} ${cardFundingCopy()}`, inputSchema: z.object({}) },
      async () => {
        const networks = supportedSummary({ cardInProduction: productionCardEnabled });
        return text(networks.map((n) => `${n.network}: ${n.assets.map((a) => a.asset).join(", ")}`).join("\n"), { networks });
      },
    );

    server.registerTool(
      "create_spend_policy",
      {
        title: "Create a spend policy",
        description: `Create a spend policy for an agent (per-transaction cap, daily/weekly/monthly limits, allowed networks/coins, allowed or blocked recipients, owner approval above an amount). Returns policyId, ownerToken and agentToken once: keep them secret. ${ENFORCEMENT_NOTE}`,
        inputSchema: z.object(policyShape),
      },
      safe("create_spend_policy", async (input) => {
        const r = await createPolicy(input);
        if (!r.ok) return fail(r.error);
        return text(`Policy ${r.policy.id} created for ${r.policy.agentName} (storage: ${r.storage}). Save the tokens now; they are not shown again.\nownerToken (keep for the owner): ${r.ownerToken}\nagentToken (give to the agent): ${r.agentToken}`, { policyId: r.policy.id, policy: r.policy, ownerToken: r.ownerToken, agentToken: r.agentToken, storage: r.storage });
      }),
    );

    server.registerTool(
      "get_spend_policy",
      { title: "Read a spend policy", description: "Read a spend policy and what has been spent in the last 24 hours, 7 days and 30 days.", inputSchema: z.object({ policyId: POLICY_ID }) },
      safe("get_spend_policy", async ({ policyId }) => {
        const r = await getPolicy(policyId);
        if (!r) return fail("Policy not found.");
        const p = publicPolicy(r);
        return text(`Policy ${p.id} for ${p.agentName}: max $${p.maxPerTransactionUsd}/tx; spent $${p.spent.last24hUsd} (24h), $${p.spent.last7dUsd} (7d).`, { policy: p });
      }),
    );

    server.registerTool(
      "update_spend_policy",
      {
        title: "Update a spend policy",
        description: "Change a spend policy. Needs the ownerToken. Only the fields you pass change.",
        inputSchema: z.object({ policyId: POLICY_ID, ownerToken: TOKEN, ...Object.fromEntries(Object.entries(policyShape).map(([k, v]) => [k, (v as z.ZodType).optional()])) }),
      },
      safe("update_spend_policy", async ({ policyId, ownerToken, ...rest }) => {
        const r = await updatePolicy(policyId as string, ownerToken as string, rest);
        if (!r.ok) return fail(r.error);
        return text(`Policy ${r.policy.id} updated (version ${r.policy.version}).`, { policy: r.policy });
      }),
    );

    server.registerTool(
      "check_payment",
      {
        title: "Check a payment against a spend policy",
        description: "Call before paying. Returns decision allow | deny | require_approval with each gate's result. Only pay on allow. With record=true and the agentToken, an allowed payment is added to the spend ledger (counts toward daily/weekly/monthly limits).",
        inputSchema: z.object({
          policyId: POLICY_ID,
          amountUsd: z.number().min(0.01).max(1_000_000).describe("Amount in USD, at least 0.01 (one cent). Amounts are counted in whole cents, rounded up."),
          recipient: RECIPIENT.optional().describe("Address or merchant (domain) being paid"),
          network: NETWORK.optional(),
          asset: ASSET.exclude(["ANY"]).optional(),
          memo: z.string().max(140).optional(),
          record: z.boolean().optional(),
          agentToken: TOKEN.optional().describe("Required when record=true"),
        }),
      },
      safe("check_payment", async ({ policyId, agentToken, ...p }) => {
        const r = await checkPayment(policyId, agentToken ?? null, p);
        if (!r.ok) return fail(r.error);
        const { ok: _ok, ...data } = r;
        const failed = r.gates.filter((g) => !g.pass).map((g) => `${g.gate}: ${g.detail}`);
        return text(`Decision: ${r.decision.toUpperCase()}${failed.length ? `\n${failed.join("\n")}` : ""}${r.recorded ? "\nRecorded in the spend ledger." : ""}`, data);
      }),
    );
  },
  { serverInfo: { name: "asgpay-fund", version: "0.3.0" } },
);

const rpcError = (status: number, code: number, message: string) =>
  Response.json({ jsonrpc: "2.0", error: { code, message }, id: null }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Guard in front of the MCP SDK (security review H2/M6/L1):
 * - per-instance rate limit (Vercel Firewall rules are the real limit, see docs/security/rate-limits.md);
 * - POST bodies are read with a hard 16 KB cap while streaming (the SDK default is 4 MB);
 * - JSON-RPC batches are rejected, so one HTTP request is one MCP call and counts once against the rate limit.
 */
async function limited(req: Request) {
  const rl = rateLimit(`mcp:${clientIp(req)}`, Number(process.env.LINKS_RATE_LIMIT_PER_MIN ?? 30));
  if (!rl.ok) return Response.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
  if (req.method !== "POST") return handler(req);
  const body = await readCappedText(req, MAX_BODY.mcp);
  if (!body.ok) return rpcError(body.status, body.status === 413 ? -32000 : -32700, body.status === 413 ? "Request too large." : "Parse error.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.text);
  } catch {
    return rpcError(400, -32700, "Parse error.");
  }
  if (Array.isArray(parsed)) return rpcError(400, -32600, "Batch requests are not supported.");
  const headers = new Headers(req.headers);
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  return handler(new Request(req.url, { method: "POST", headers, body: body.text }));
}

export { limited as GET, limited as POST, limited as DELETE };
