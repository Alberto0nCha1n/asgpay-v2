import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { baseUrl, buildFundingLink, clientIp } from "@/lib/links";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "create_funding_link",
      {
        title: "Create a funding link",
        description:
          "Create a shareable ASG Pay link that lets a human or another agent fund a Base wallet with USDC (card via Wert, or a direct USDC transfer on Base). Stateless; returns the URL and a QR code URL. Share the URL with the payer. The payer should verify the address.",
        inputSchema: z.object({
          agentName: z.string().max(64).describe("Display name of the agent being funded"),
          toAddress: z.string().describe("Base wallet address (0x…, EIP-55 checksum or lowercase)"),
          toAmount: z.number().positive().optional().describe("Amount in USD (default bounds 10–2000). Omit to let the payer choose."),
          memo: z.string().max(140).optional().describe("Optional note shown to the payer"),
        }),
      },
      async ({ agentName, toAddress, toAmount, memo }) => {
        const r = buildFundingLink({ agentName, toAddress, toAmount, memo, toToken: "USDC", toChain: "Base" }, baseUrl());
        if (!r.ok) return { isError: true, content: [{ type: "text", text: r.error }] };
        const { ok: _ok, ...data } = r;
        return {
          content: [{ type: "text", text: `Funding link: ${r.url}\nQR: ${r.qrSvgUrl}\n${r.verifyNote}` }],
          structuredContent: data,
        };
      },
    );
  },
  { serverInfo: { name: "asgpay-fund", version: "0.2.0" } },
);

async function limited(req: Request) {
  const rl = rateLimit(`mcp:${clientIp(req)}`, Number(process.env.LINKS_RATE_LIMIT_PER_MIN ?? 30));
  if (!rl.ok) return Response.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
  return handler(req);
}

export { limited as GET, limited as POST, limited as DELETE };
