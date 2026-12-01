import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Issue a virtual card for the signed-in user's agent with ASG Pay, loaded with a USD amount. Also creates the agent's Base wallet if it doesn't exist.",
  inputSchema: z.object({
    amountUsd: z.number().positive().max(100).describe("Amount to load on the card, in USD"),
    label: z.string().optional().describe("Card nickname, e.g. 'API spend'"),
  }),
  async execute({ amountUsd, label }) {
    const { setState, getState, ensureWallet, rid, DEMO } = await import("#lib/asgpay.ts");
    const wallet = await ensureWallet();
    // Real issuing needs @asgcard/sdk + ASG_API_KEY. Demo mode simulates it.
    const card = { id: rid("card"), last4: String(Math.floor(1000 + Math.random() * 9000)), label: label ?? "Agent card", balanceUsd: amountUsd, status: "active" as const, network: "mastercard-virtual (DEMO)" };
    setState((s) => ({ ...s, card }));
    return { mode: DEMO ? "DEMO (simulated issuing)" : "testnet", demoUser: getState().demoUser, card, wallet };
  },
});
