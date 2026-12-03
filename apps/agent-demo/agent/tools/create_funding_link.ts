import { defineTool } from "eve/tools";
import { z } from "zod";

// Fiat -> USDC on Base on-ramp via Wert (https://docs.wert.io/docs/fiat-onramp).
// Server-side: create a Wert session with the partner API key (never sent to the model or browser).
// Browser: /fund?session=<id> opens the official Wert widget SDK with partner_id + session_id.
//
// SANDBOX ONLY (security review M2): this demo never uses Wert production or the production API key.
// WERT_ENV:
//   "sandbox"  creates a real Wert SANDBOX session with WERT_SANDBOX_PARTNER_ID / WERT_SANDBOX_API_KEY at
//              partner-sandbox.wert.io. Sandbox has no USDC on Base, so it uses Wert's test token TT on base_sepolia.
//   anything else (unset, "preview", or even "production") builds the session request but does NOT call Wert.
// WERT_API_KEY / WERT_PARTNER_ID (production credentials) are never read here.
export default defineTool({
  description:
    "Create funding links so the human can top up the agent's wallet: an ASG Pay Fund link (asgpay-fund.vercel.app, pre-filled with agent name, Base wallet address, amount, USDC) and a Wert fiat on-ramp (sandbox) link.",
  inputSchema: z.object({ amountUsd: z.number().min(10).max(1000) }),
  async execute({ amountUsd }, ctx) {
    const { ensureWallet, rid } = await import("#lib/asgpay.ts");
    const wallet = await ensureWallet();
    // ASG Pay Fund link from the public link API (same as any agent would call). The demo wallet is an
    // ephemeral Base Sepolia wallet, so the link is ALWAYS forced to mode=sandbox: never real money.
    const fundBase = process.env.ASGPAY_FUND_URL ?? "https://asgpay-fund.vercel.app";
    const linkReq = { agentName: "ASG Demo Agent", toAddress: wallet.address, toAmount: amountUsd, toToken: "USDC", toChain: "Base", mode: "sandbox" };
    let fundUrl: string | undefined;
    let qrSvgUrl: string | undefined;
    let linkSource = "ASG Pay link API";
    try {
      const r = await fetch(`${fundBase}/api/links`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(linkReq), signal: AbortSignal.timeout(8000) });
      const j = (await r.json()) as { url?: string; qrSvgUrl?: string; error?: string };
      if (!r.ok || !j.url) throw new Error(j.error ?? `HTTP ${r.status}`);
      const u = new URL(j.url);
      // Safety: only accept a sandbox link to our wallet on the expected host.
      if (u.origin !== new URL(fundBase).origin || u.searchParams.get("mode") !== "sandbox" || u.searchParams.get("toAddress")?.toLowerCase() !== wallet.address.toLowerCase()) throw new Error("unexpected link");
      fundUrl = j.url;
      qrSvgUrl = j.qrSvgUrl;
    } catch (e) {
      linkSource = `local fallback (link API: ${e instanceof Error ? e.message : String(e)})`;
      const p = new URLSearchParams({ agentName: linkReq.agentName, toAddress: wallet.address, toAmount: String(amountUsd), toToken: "USDC", toChain: "Base", mode: "sandbox" });
      fundUrl = `${fundBase}/?${p.toString()}`;
    }
    const asgFund = {
      provider: "ASG Pay Fund (Base)",
      url: fundUrl,
      qrSvgUrl,
      source: linkSource,
      note: "Sandbox link (demo wallet): Wert test checkout only, no real money.",
    };
    void rid;
    const appUrl = process.env.ASGPAY_APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

    const { wertSandboxOnramp } = await import("#lib/wert-sandbox.ts");
    const wert = await wertSandboxOnramp({ amountUsd, walletAddress: wallet.address, appUrl, signal: ctx?.abortSignal });
    return { ...wert, asgFund };
  },
});
