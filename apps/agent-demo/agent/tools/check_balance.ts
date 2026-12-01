import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "Check the agent's card balance, wallet, remaining policy budget and recent payments.",
  inputSchema: z.object({}),
  async execute() {
    const { getState, getEngine, DEMO, NETWORK } = await import("#lib/asgpay.ts");
    const s = getState();
    const engine = await getEngine();
    return { mode: DEMO ? "DEMO" : "testnet", demoUser: s.demoUser, network: NETWORK, card: s.card ?? null, wallet: s.wallet ?? null, spentUsd: engine.getSpent(), remainingBudgetUsd: engine.getRemainingBudget(), recentPayments: s.txs.slice(-5) };
  },
});
