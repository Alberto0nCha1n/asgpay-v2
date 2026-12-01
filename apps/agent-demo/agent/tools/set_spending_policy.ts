import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Set the agent's spending policy enforced by ASG Pay's fail-closed PolicyEngine: per-transaction cap, budget, chain allowlist (Base only: base-sepolia for testnet, base for production) and optional destination allowlist.",
  inputSchema: z.object({
    maxAmountPerTransaction: z.number().positive().optional(),
    budgetUsd: z.number().positive().optional().describe("Total budget cap in USD"),
    allowedChains: z.array(z.string()).optional().describe("Base networks only: 'base-sepolia' (testnet) or 'base' (mainnet)"),
    allowedDestinations: z.array(z.string()).optional(),
  }),
  async execute(input) {
    const { setState, getState, getEngine, BASE_NETWORKS } = await import("#lib/asgpay.ts");
    const ok = (c: string) => (BASE_NETWORKS as readonly string[]).includes(c);
    const rejectedChains = (input.allowedChains ?? []).filter((c) => !ok(c));
    const chains = (input.allowedChains ?? []).filter(ok);
    setState((s) => ({
      ...s,
      policy: {
        maxAmountPerTransaction: input.maxAmountPerTransaction ?? s.policy.maxAmountPerTransaction,
        monthlyBudget: input.budgetUsd ?? s.policy.monthlyBudget,
        allowedChains: chains.length ? chains : s.policy.allowedChains,
        allowedDestinations: input.allowedDestinations ?? s.policy.allowedDestinations,
      },
    }));
    const engine = await getEngine();
    return { policy: { ...engine.getPolicy(), allowedChains: getState().policy.allowedChains }, remainingBudgetUsd: engine.getRemainingBudget(), enforcedBy: "@asgcard/pay PolicyEngine (real)", ...(rejectedChains.length ? { rejectedChains, note: "ASG Pay v2 runs on Base only" } : {}) };
  },
});
