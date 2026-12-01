// x402-style paywalled demo API (DEMO). 402 with a USDC-on-Base challenge until an X-PAYMENT proof is sent.
const prices: Record<string, { usd: number; network: string }> = {
  "premium-data": { usd: 0.5, network: "base-sepolia" },
  "gpu-quote": { usd: 2, network: "base-sepolia" },
  expensive: { usd: 9, network: "base-sepolia" },
  "solana-data": { usd: 1, network: "solana-devnet" },
};

export async function GET(req: Request, { params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  const p = prices[resource];
  if (!p) return Response.json({ error: "not found" }, { status: 404 });
  if (!req.headers.get("x-payment")) {
    return Response.json(
      {
        x402Version: 1,
        error: "Payment Required",
        resource: { url: `/api/paid/${resource}`, usdAmount: p.usd, description: `ASG demo resource ${resource}` },
        accepts: [{ scheme: "exact", network: p.network, maxAmountRequired: String(p.usd * 1e6), asset: "USDC", payTo: "0x000000000000000000000000000000000000dEaD" }],
      },
      { status: 402 },
    );
  }
  return Response.json(
    { ok: true, demo: true, resource, data: resource === "gpu-quote" ? { gpu: "H100", region: "LATAM (demo)" } : { insight: "Paid content unlocked by an eve agent via ASG Pay", ts: Date.now() } },
    { headers: { "x-payment-response": "demo-receipt" } },
  );
}
