import { defineTool } from "eve/tools";
import { z } from "zod";

// Fiat -> USDC on Base on-ramp via Wert (https://docs.wert.io/docs/fiat-onramp).
// Server-side: create a Wert session with the partner API key (never sent to the model or browser).
// Browser: /fund?session=<id> opens the official Wert widget SDK with partner_id + session_id.
//
// WERT_ENV:
//   "preview"    (default) build the session request but do NOT call Wert.
//   "sandbox"    uses WERT_PARTNER_ID / WERT_API_KEY sandbox creds (or WERT_SANDBOX_*), partner-sandbox.wert.io. Sandbox has
//                no USDC on Base, so it uses Wert's test token TT on base_sepolia.
//   "production" USDC on Base mainnet. Refuses unless the destination is an address the team controls:
//                WERT_DESTINATION_ADDRESS, or the agent wallet when AGENT_EVM_PRIVATE_KEY is set.
export default defineTool({
  description:
    "Create funding links so the human can top up the agent's wallet: an ASG Pay Fund link (asgpay-fund.vercel.app, pre-filled with agent name, Base wallet address, amount, USDC) and a Wert fiat on-ramp (sandbox) link.",
  inputSchema: z.object({ amountUsd: z.number().min(10).max(1000) }),
  async execute({ amountUsd }, ctx) {
    const { ensureWallet, rid } = await import("#lib/asgpay.ts");
    const wallet = await ensureWallet();
    const env = (process.env.WERT_ENV ?? "preview") as "preview" | "sandbox" | "production";
    const isProd = env === "production";
    const destination = isProd ? process.env.WERT_DESTINATION_ADDRESS ?? (wallet.persistentKey ? wallet.address : undefined) : wallet.address;
    const session = {
      flow_type: "simple_full_restrict",
      wallet_address: destination ?? wallet.address,
      currency: "USD",
      commodity: env === "sandbox" ? "TT" : "USDC",
      network: env === "sandbox" ? "base_sepolia" : "base",
      currency_amount: amountUsd,
    };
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

    if (env === "preview" || (isProd && !destination)) {
      return {
        provider: "Wert",
        mode: isProd ? "PRODUCTION BLOCKED: no team-controlled destination (set WERT_DESTINATION_ADDRESS)" : "PREVIEW (no Wert API call)",
        onramp: { asset: "USDC", network: "base", to: session.wallet_address, amountUsd },
        widgetLink: `${appUrl}/fund?preview=1&amount=${amountUsd}&address=${session.wallet_address}`,
        asgFund,
      };
    }
    const apiKey = isProd ? process.env.WERT_API_KEY : process.env.WERT_SANDBOX_API_KEY ?? process.env.WERT_API_KEY;
    if (!apiKey) return { provider: "Wert", error: "Missing WERT_API_KEY" };
    const host = isProd ? "https://partner.wert.io" : "https://partner-sandbox.wert.io";
    const res = await fetch(`${host}/api/external/hpp/create-session`, {
      method: "POST",
      headers: { "X-Api-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(session),
      signal: ctx?.abortSignal,
    });
    if (!res.ok) return { provider: "Wert", mode: env, error: `Wert create-session failed: HTTP ${res.status}` };
    const { sessionId } = (await res.json()) as { sessionId: string };
    return {
      provider: "Wert",
      mode: isProd ? "PRODUCTION (real card charge if completed!)" : "SANDBOX (test card, OTP 0000)",
      onramp: { asset: session.commodity, network: session.network, to: session.wallet_address, amountUsd },
      widgetLink: `${appUrl}/fund?session=${sessionId}&env=${env}`,
      asgFund,
    };
  },
});
