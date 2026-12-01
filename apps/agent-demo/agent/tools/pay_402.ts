import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Call an HTTP API on the user's behalf. If it answers 402 Payment Required (x402 on Base, USDC), check the price against the ASG Pay PolicyEngine and the Base-only allowlist, settle it (DEMO), retry, and return the paid response.",
  inputSchema: z.object({ url: z.string().url().describe("Endpoint to call, e.g. https://<app>/api/paid/premium-data") }),
  async execute({ url }) {
    const { getState, setState, getEngine, rid, DEMO } = await import("#lib/asgpay.ts");
    const first = await fetch(url);
    if (first.status !== 402) return { status: first.status, paid: false, body: (await first.text()).slice(0, 2000) };

    const challenge: any = await first.json().catch(() => ({}));
    const accept = challenge.accepts?.[0] ?? {};
    const amountUsd = Number(challenge.resource?.usdAmount ?? accept.usdAmount ?? (accept.maxAmountRequired ? Number(accept.maxAmountRequired) / 1e6 : NaN));
    const network = String(accept.network ?? "unknown");
    const payTo = String(accept.payTo ?? "unknown");
    if (!Number.isFinite(amountUsd)) return { status: 402, paid: false, reason: "Could not read price from 402 challenge", challenge };

    const s = getState();
    if (!s.policy.allowedChains.includes(network))
      return { status: 402, paid: false, blockedBy: "chain allowlist (Base only)", network, allowedChains: s.policy.allowedChains };
    const engine = await getEngine();
    if (!engine.checkPolicy(amountUsd, payTo))
      return { status: 402, paid: false, blockedBy: "PolicyEngine (fail-closed)", amountUsd, policy: engine.getPolicy(), remainingBudgetUsd: engine.getRemainingBudget() };
    if (s.card && s.card.balanceUsd < amountUsd) return { status: 402, paid: false, blockedBy: "insufficient card balance", balanceUsd: s.card.balanceUsd };

    // Settlement. DEMO: simulated tx hash. testnet mode would use OwsClient + EvmPaymentAdapter on Base.
    const txHash = DEMO ? `0xDEMO${rid("").slice(1)}` : "testnet-settlement-not-wired";
    const proof = Buffer.from(JSON.stringify({ scheme: "exact", network, payTo, amountUsd, txHash, demo: DEMO })).toString("base64");
    const paid = await fetch(url, { headers: { "X-PAYMENT": proof } });
    const tx = { id: rid("tx"), amountUsd, to: payTo, resource: url, status: paid.ok ? "settled" : `retry ${paid.status}`, txHash, at: new Date().toISOString() };
    setState((st) => ({
      ...st,
      spentUsd: +(st.spentUsd + amountUsd).toFixed(2),
      card: st.card ? { ...st.card, balanceUsd: +(st.card.balanceUsd - amountUsd).toFixed(2) } : st.card,
      txs: [...st.txs, tx],
    }));
    const after = getState();
    return {
      mode: DEMO ? "DEMO (simulated settlement)" : "testnet",
      status: paid.status, paid: paid.ok, tx,
      remainingCardBalanceUsd: after.card?.balanceUsd,
      remainingBudgetUsd: +(after.policy.monthlyBudget - after.spentUsd).toFixed(2),
      body: (await paid.text()).slice(0, 2000),
    };
  },
});
