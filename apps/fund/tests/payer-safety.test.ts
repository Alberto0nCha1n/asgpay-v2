// Security review M4 / M7 / L4 / L7: payer-facing safety of funding links.
// Run: npm test (no network, no Wert calls).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.WERT_PRODUCTION_PAIRS;
delete process.env.WERT_BTC_ENABLED;

const { blockedDestination } = await import("@/lib/destinations");
const { brandTerm, hasLink, labelProblem } = await import("@/lib/labels");
const { buildFundingLink, resolveTarget } = await import("@/lib/links");
const { cardOffered, productionCardEnabled, cardFundingCopy } = await import("@/lib/config");
const { supportedSummary } = await import("@/lib/assets");
const { buildCsp, permissionsPolicy, API_CSP } = await import("@/lib/csp");

const WALLET = "0x52908400098527886E0F7030069857D2E4169EE7";
const ORIGIN = "https://asgpay-fund.vercel.app";

test("M4: token contracts, burn and system addresses are refused on every surface (resolveTarget)", () => {
  const bad: [string, string][] = [
    ["Base", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"], // USDC on Base
    ["Base", "0x4200000000000000000000000000000000000006"], // WETH predeploy
    ["Ethereum", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"], // USDC on Ethereum
    ["Ethereum", "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"], // WETH
    ["Polygon", "0x0000000000000000000000000000000000001010"], // POL token
    ["Arbitrum", "0x000000000000000000000000000000000000dEaD"],
    ["Base", "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE"],
    ["Ethereum", "0x0000000000000000000000000000000000000001"], // ecrecover precompile
    ["Base", "0x4200000000000000000000000000000000000016"], // L2ToL1MessagePasser
    ["Solana", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"], // USDC mint
    ["Solana", "So11111111111111111111111111111111111111112"],
    ["Solana", "1nc1nerator11111111111111111111111111111111"],
    ["Bitcoin", "1BitcoinEaterAddressDontSendf59kuE"],
    ["Bitcoin", "1111111111111111111114oLvT2"],
  ];
  for (const [toChain, toAddress] of bad) {
    const r = resolveTarget({ toChain, toAddress });
    assert.equal(r.ok, false, `${toChain} ${toAddress} should be refused`);
    if (!r.ok) assert.match(r.error, /token|burn|system|not a wallet/i);
  }
  // Lower-case input is normalised and still caught.
  assert.equal(resolveTarget({ toChain: "Base", toAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" }).ok, false);
});

test("M4: ordinary wallets still work", () => {
  assert.equal(resolveTarget({ toChain: "Base", toAddress: WALLET }).ok, true);
  assert.equal(resolveTarget({ toChain: "Bitcoin", toAddress: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq" }).ok, true);
  assert.equal(resolveTarget({ toChain: "Solana", toAddress: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM" }).ok, true);
  assert.equal(blockedDestination("ethereum", "0x0000000000000000000000000000000000000100"), "That is a system (precompile/predeploy) address, not a wallet.");
  assert.equal(blockedDestination("ethereum", "0x0000000000000000000000000000000000000200"), null);
});

test("M4: REST/MCP link creation refuses blocked destinations and brand/link labels", () => {
  const ok = buildFundingLink({ agentName: "Research Agent", toAddress: WALLET, toAmount: 25, memo: "GPU credits" }, ORIGIN);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.match(ok.verifyNote, /not verified/);
  const burn = buildFundingLink({ agentName: "Research Agent", toAddress: "0x000000000000000000000000000000000000dEaD" }, ORIGIN);
  assert.equal(burn.ok, false);
  for (const agentName of ["ASG Pay Support", "ASGPay refunds", "A.S.G treasury", "Wert payments", "Vercel billing"]) {
    const r = buildFundingLink({ agentName, toAddress: WALLET }, ORIGIN);
    assert.equal(r.ok, false, agentName);
  }
  const memo = buildFundingLink({ agentName: "Bot", toAddress: WALLET, memo: "official refund from asgpay" }, ORIGIN);
  assert.equal(memo.ok, false);
  const link = buildFundingLink({ agentName: "Bot", toAddress: WALLET, memo: "verify at https://evil.example" }, ORIGIN);
  assert.equal(link.ok, false);
});

test("M4: brand detection avoids obvious false positives", () => {
  for (const s of ["Research Agent", "Asgard", "Power Trader", "Lowertown bot", "Agent 456", "AS Group", "Demo Agent"]) assert.equal(brandTerm(s), null, s);
  for (const s of ["ASG", "4SG pay", "ＡＳＧ", "myASGPayWallet", "a s g", "Wert", "ASG-Card"]) assert.notEqual(brandTerm(s), null, s);
  assert.equal(hasLink("GPU credits v1.2"), false);
  assert.equal(hasLink("go to asgpay.io"), true);
  assert.equal(labelProblem("memo", ""), null);
});

test("L4: the funding page keeps no per-request state in module scope", () => {
  const src = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /^let |^var /m);
  assert.match(src, /UNVERIFIED_NOTE/);
  assert.match(src, /unverified/);
});

test("L7: production card checkout only for verified pairs (USDC on Base) unless opted in", () => {
  assert.equal(productionCardEnabled("base", "USDC"), true);
  assert.equal(productionCardEnabled("ethereum", "USDC"), false);
  assert.equal(productionCardEnabled("solana", "SOL"), false);
  assert.equal(productionCardEnabled("bitcoin", "BTC"), false);
  assert.equal(cardOffered("base", "USDC", "production"), true);
  assert.equal(cardOffered("ethereum", "ETH", "production"), false);
  assert.equal(cardOffered("ethereum", "ETH", "sandbox"), true); // sandbox test assets unchanged
  const summary = supportedSummary({ cardInProduction: productionCardEnabled });
  const prod = summary.flatMap((n) => n.assets.filter((a) => a.card.production).map((a) => `${n.id}:${a.asset}`));
  assert.deepEqual(prod, ["base:USDC"]);
  assert.match(cardFundingCopy(), /USDC on Base;/);

  process.env.WERT_PRODUCTION_PAIRS = "ethereum:USDC, polygon:pol";
  try {
    assert.equal(productionCardEnabled("ethereum", "USDC"), true);
    assert.equal(productionCardEnabled("polygon", "POL"), true);
    assert.equal(productionCardEnabled("arbitrum", "ETH"), false);
  } finally {
    delete process.env.WERT_PRODUCTION_PAIRS;
  }
  process.env.WERT_BTC_ENABLED = "true";
  try {
    assert.equal(productionCardEnabled("bitcoin", "BTC"), true);
  } finally {
    delete process.env.WERT_BTC_ENABLED;
  }
});

test("M7: CSP is strict, nonce-based, frames only Wert, and cannot be framed", () => {
  const csp = buildCsp("abc123");
  assert.match(csp, /script-src 'self' 'nonce-abc123' 'strict-dynamic'(;|$)/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /frame-src https:\/\/widget\.wert\.io https:\/\/sandbox\.wert\.io/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'none'/);
  assert.match(buildCsp("n", { dev: true }), /'unsafe-eval'/);
  assert.match(API_CSP, /default-src 'none'/);
  assert.match(permissionsPolicy(), /camera=\(self "https:\/\/widget\.wert\.io" "https:\/\/sandbox\.wert\.io"\)/);
  assert.match(permissionsPolicy(), /geolocation=\(\)/);
});
