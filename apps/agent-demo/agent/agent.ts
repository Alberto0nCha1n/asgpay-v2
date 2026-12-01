import { defineAgent } from "eve";
import { mockModel } from "eve/evals";

// With AI_GATEWAY_API_KEY (or OPENAI_API_KEY / `eve dev` /login) the real model runs.
// Without a key, ASGPAY_SCRIPTED_MODEL=1 runs a deterministic scripted model so the
// tool flow can be demoed offline. The tools themselves are identical in both modes.
function summarize(name: string, o: any): string {
  if (typeof o !== "object" || !o) return `- ${name}: ${o}`;
  switch (name) {
    case "issue_virtual_card": return `- 💳 Issued ${o.card.label} •••• ${o.card.last4} with $${o.card.balanceUsd} [${o.mode}]. Agent wallet ${o.wallet.address} on ${o.wallet.chain}.`;
    case "set_spending_policy": return `- 🛡️ Policy: max $${o.policy.maxAmountPerTransaction}/tx, budget $${o.policy.monthlyBudget}, network ${o.policy.allowedChains.join(", ")} (Base only) (enforced by ${o.enforcedBy}).`;
    case "pay_402": return o.paid ? `- ✅ Paid $${o.tx.amountUsd} to unlock ${o.tx.resource} (tx ${o.tx.txHash}) [${o.mode}]. Card balance $${o.remainingCardBalanceUsd}, budget left $${o.remainingBudgetUsd}. Response: ${o.body}` : `- ⛔ Payment blocked by ${o.blockedBy ?? o.reason}${o.amountUsd ? ` (asked $${o.amountUsd})` : ""}. No money moved.`;
    case "create_funding_link": return o.error ? `- ⚠️ ${o.error}` : `- 🔗 **[Fund this agent → $${o.onramp.amountUsd} USDC](${o.asgFund.url})** via ASG Pay Fund\n  ${o.asgFund.note}\n- 🧪 [Test with the Wert sandbox](${o.widgetLink}) — ${o.onramp.asset} on ${o.onramp.network} to ${o.onramp.to} [${o.mode}]`;
    case "check_balance": return `- 📊 Card $${o.card?.balanceUsd ?? 0}, spent $${o.spentUsd}, budget left $${o.remainingBudgetUsd}, ${o.recentPayments.length} payment(s).`;
    default: return `- ${name}: ${JSON.stringify(o)}`;
  }
}
const turnStart = { turn: -1, base: 0 };
const scripted = mockModel({
  modelId: "asgpay-scripted-demo",
  provider: "asgpay-demo",
  respond: ({ lastUserMessage, userMessageCount, toolResults: all }) => {
    if (turnStart.turn !== userMessageCount) { turnStart.turn = userMessageCount; turnStart.base = all.length; }
    const toolResults = all.slice(turnStart.base);
    const msg = String(lastUserMessage ?? "");
    const url = msg.match(/https?:\/\/\S+/)?.[0] ?? "/api/paid/premium-data";
    const amt = Number(msg.match(/\$(\d+(?:\.\d+)?)/)?.[1] ?? 20);
    const cap = Number(msg.match(/\$(\d+(?:\.\d+)?)\s*(?:per|\/)[ -]?(?:tx|transaction)/i)?.[1] ?? 5);
    const done = new Set(toolResults.map((r: any) => r.toolName ?? r.name));
    const wantsCard = /card|tarjeta/i.test(msg);
    const wantsPay = /pay|paga|402/i.test(msg);
    if (wantsCard && !done.has("issue_virtual_card")) return { toolCalls: [{ name: "issue_virtual_card", input: { amountUsd: amt } }] };
    if (wantsCard && !done.has("set_spending_policy")) return { toolCalls: [{ name: "set_spending_policy", input: { maxAmountPerTransaction: cap, budgetUsd: amt, allowedChains: [process.env.ASGPAY_NETWORK === "base" ? "base" : "base-sepolia"] } }] };
    if (wantsPay && !done.has("pay_402")) return { toolCalls: [{ name: "pay_402", input: { url } }] };
    if (/fund|recarga/i.test(msg) && !done.has("create_funding_link")) return { toolCalls: [{ name: "create_funding_link", input: { amountUsd: amt } }] };
    if (/balance|saldo/i.test(msg) && !done.has("check_balance")) return { toolCalls: [{ name: "check_balance", input: {} }] };
    if (toolResults.length === 0) return "I'm your ASG Pay agent. Try: 'give my agent a $20 card with a $5 per-transaction limit, then pay https://asgpay-v2-demo.vercel.app/api/paid/premium-data'.";
    return toolResults.map((r: any) => summarize(r.toolName ?? r.name, r.output ?? r.result)).join("\n") + "\n\n_(scripted demo model, no LLM key)_";
  },
});

export default defineAgent({
  model: process.env.ASGPAY_SCRIPTED_MODEL === "1" ? scripted : "openai/gpt-6-luna-fast",
  reasoning: "low",
  build: { externalDependencies: ["@asgcard/pay", "@open-wallet-standard/core", "@solana/web3.js", "@solana/spl-token", "@stellar/stellar-sdk", "viem"] },
});
