// Local x402-style paywalled API for the demo. Run: node scripts/mock-402.mjs
import http from "node:http";
const PORT = Number(process.env.PORT ?? 4021);
const prices = { "/premium-data": 0.5, "/gpu-quote": 2, "/expensive": 9, "/solana-data": 1 };
http.createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  const price = prices[path];
  if (price === undefined) { res.writeHead(404).end("not found"); return; }
  if (!req.headers["x-payment"]) {
    res.writeHead(402, { "content-type": "application/json" });
    res.end(JSON.stringify({
      x402Version: 1,
      error: "Payment Required",
      resource: { url: path, usdAmount: price, description: `ASG demo resource ${path}` },
      accepts: [{ scheme: "exact", network: path === "/solana-data" ? "solana-devnet" : (process.env.MOCK_NETWORK ?? "base-sepolia"), maxAmountRequired: String(price * 1e6), asset: "USDC", payTo: "0x000000000000000000000000000000000000dEaD" }],
    }));
    return;
  }
  res.writeHead(200, { "content-type": "application/json", "x-payment-response": "demo-receipt" });
  res.end(JSON.stringify({ ok: true, resource: path, data: path === "/gpu-quote" ? { gpu: "H100", region: "LATAM (demo)", usdPerHour: "demo" } : { insight: "Paid content unlocked by an eve agent via ASG Pay", ts: Date.now() } }));
}).listen(PORT, () => console.log(`mock 402 API on http://localhost:${PORT} (/premium-data $0.50, /gpu-quote $2, /expensive $9, /solana-data $1 on Solana = blocked)`));
