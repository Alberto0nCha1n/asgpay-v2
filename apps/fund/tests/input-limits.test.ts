// Security review H2 / M6 / L1: oversized input must be rejected cheaply, before any parsing.
// Run: npm test (no network; in-memory policy store).
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.BLOB_READ_WRITE_TOKEN;

const { base58Decode, guessAddressKind, validateAddressFor, validateBitcoinAddress, validateSolanaAddress } = await import("@/lib/chains");
const { buildFundingLink, resolveTarget } = await import("@/lib/links");
const { readCappedText } = await import("@/lib/http");
const { MAX_LEN, MAX_BODY } = await import("@/lib/input-limits");
const mcp = await import("@/app/api/mcp/route");
const links = await import("@/app/api/links/route");
const policies = await import("@/app/api/policies/route");

const ONE_MB_B58 = "1" + "z".repeat(1_000_000);
const ms = (fn: () => unknown) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};

/** A request whose body arrives as a stream without Content-Length (like chunked transfer encoding). */
function streamed(url: string, bytes: number, headers: Record<string, string> = {}) {
  let sent = 0;
  const chunk = new TextEncoder().encode(`{"x":"${"a".repeat(4090)}`);
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent >= bytes) return c.close();
      c.enqueue(chunk);
      sent += chunk.byteLength;
    },
  });
  return new Request(url, { method: "POST", body, headers: { "content-type": "application/json", ...headers }, duplex: "half" } as RequestInit);
}

test("Bitcoin/Solana/base58: a 1 MB address is rejected in well under 50 ms (was ~seconds, O(n²))", () => {
  // Reference: before this fix, 100k chars took ~1.6 s locally and cost grows with the square of the length.
  const checks: [string, () => unknown][] = [
    ["base58Decode", () => assert.equal(base58Decode(ONE_MB_B58), null)],
    ["validateBitcoinAddress", () => assert.equal(validateBitcoinAddress(ONE_MB_B58).ok, false)],
    ["validateSolanaAddress", () => assert.equal(validateSolanaAddress(ONE_MB_B58).ok, false)],
    ["validateAddressFor(bitcoin)", () => assert.equal(validateAddressFor("bitcoin", ONE_MB_B58).ok, false)],
    ["validateAddressFor(evm)", () => assert.equal(validateAddressFor("evm", ONE_MB_B58).ok, false)],
    ["guessAddressKind", () => assert.equal(guessAddressKind(ONE_MB_B58), null)],
    ["resolveTarget", () => assert.equal(resolveTarget({ toAddress: ONE_MB_B58 }).ok, false)],
    ["buildFundingLink", () => assert.equal(buildFundingLink({ toAddress: ONE_MB_B58, toChain: "bitcoin" }, "http://x").ok, false)],
  ];
  for (const [name, fn] of checks) {
    const t = ms(fn);
    assert.ok(t < 50, `${name} took ${t.toFixed(1)} ms`);
  }
});

test("length cap is just above real addresses: valid addresses still pass, 129 chars do not", () => {
  assert.equal(validateAddressFor("bitcoin", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq").ok, true);
  assert.equal(validateAddressFor("bitcoin", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa").ok, true);
  assert.equal(validateAddressFor("solana", "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T").ok, true);
  assert.equal(validateAddressFor("evm", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913").ok, true);
  const long = "1".repeat(MAX_LEN.address + 1);
  for (const k of ["bitcoin", "solana", "evm"] as const) assert.match((validateAddressFor(k, long) as { error: string }).error, /too long/);
});

test("links: over-long agentName / memo / toChain are rejected, not silently truncated", () => {
  // Ordinary wallet (not a token contract): 0x8335…02913 is USDC on Base and is refused as a destination (M4).
  const base = { toAddress: "0x52908400098527886E0F7030069857D2E4169EE7", toChain: "base" };
  assert.equal(buildFundingLink({ ...base, agentName: "a".repeat(65) }, "http://x").ok, false);
  assert.equal(buildFundingLink({ ...base, memo: "m".repeat(141) }, "http://x").ok, false);
  assert.equal(buildFundingLink({ ...base, toChain: "b".repeat(41) }, "http://x").ok, false);
  assert.equal(buildFundingLink({ ...base, agentName: "a".repeat(64), memo: "m".repeat(140) }, "http://x").ok, true);
});

test("readCappedText: counts streamed bytes, ignores a missing or lying Content-Length", async () => {
  const chunked = await readCappedText(streamed("http://x", 100_000), 16 * 1024);
  assert.deepEqual(chunked, { ok: false, status: 413, error: "Request too large." });
  const lying = await readCappedText(streamed("http://x", 100_000, { "content-length": "10" }), 16 * 1024);
  assert.equal(lying.ok, false);
  const declared = await readCappedText(new Request("http://x", { method: "POST", body: "{}", headers: { "content-length": "999999" } }), 1024);
  assert.equal(declared.ok, false);
  const ok = await readCappedText(new Request("http://x", { method: "POST", body: '{"a":1}' }), 1024);
  assert.deepEqual(ok, { ok: true, text: '{"a":1}' });
});

const MCP_HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };
const mcpPost = (body: string, ip = "198.51.100.1") => mcp.POST(new Request("http://localhost/api/mcp", { method: "POST", headers: { ...MCP_HEADERS, "x-real-ip": ip }, body }));

test("MCP: JSON-RPC batches are rejected (one HTTP request = one call)", async () => {
  const one = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_supported_assets", arguments: {} } };
  const r = await mcpPost(JSON.stringify([one, { ...one, id: 2 }]), "198.51.100.2");
  assert.equal(r.status, 400);
  assert.match(await r.text(), /Batch requests are not supported/);
});

test("MCP: bodies over 16 KB are rejected before the SDK sees them, chunked or not", async () => {
  const big = await mcp.POST(streamed("http://localhost/api/mcp", 64 * 1024, { ...MCP_HEADERS, "x-real-ip": "198.51.100.3" }));
  assert.equal(big.status, 413);
  const declared = await mcpPost(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { pad: "x".repeat(MAX_BODY.mcp) } }), "198.51.100.4");
  assert.equal(declared.status, 413);
  const garbage = await mcpPost("{not json", "198.51.100.5");
  assert.equal(garbage.status, 400);
});

test("MCP: every string argument has a max length (toAddress 128, recipient 120, policyId 64, tokens 128)", async () => {
  const call = async (name: string, args: Record<string, unknown>, ip: string) => {
    const r = await mcpPost(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), ip);
    assert.equal(r.status, 200);
    return r.text();
  };
  assert.match(await call("create_funding_link", { agentName: "x", toAddress: "1".repeat(200) }, "198.51.100.10"), /isError":true/);
  assert.match(await call("check_payment", { policyId: "p".repeat(65), amountUsd: 1 }, "198.51.100.11"), /isError":true/);
  assert.match(await call("check_payment", { policyId: "pol_x", amountUsd: 1, recipient: "r".repeat(121) }, "198.51.100.12"), /isError":true/);
  assert.match(await call("update_spend_policy", { policyId: "pol_x", ownerToken: "t".repeat(129) }, "198.51.100.13"), /isError":true/);
  assert.match(await call("create_spend_policy", { agentName: "x", maxPerTransactionUsd: 1, allowedRecipients: ["a".repeat(121)] }, "198.51.100.14"), /isError":true/);
  // A normal call still works.
  assert.match(await call("list_supported_assets", {}, "198.51.100.15"), /Base: USDC, ETH/);
});

test("REST: /api/links POST rejects chunked oversized bodies; GET rejects a 1 MB-class address", async () => {
  const big = await links.POST(streamed("http://localhost/api/links", 64 * 1024, { "x-real-ip": "198.51.100.20" }));
  assert.equal(big.status, 413);
  const get = links.GET(new Request(`http://localhost/api/links?toChain=bitcoin&toAddress=${"1".repeat(5000)}`, { headers: { "x-real-ip": "198.51.100.21" } }));
  assert.equal(get.status, 400);
});

test("REST: /api/policies rejects over-long recipients instead of truncating them", async () => {
  const r = await policies.POST(new Request("http://localhost/api/policies", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "198.51.100.30" }, body: JSON.stringify({ agentName: "x", maxPerTransactionUsd: 5, blockedRecipients: ["a".repeat(121)] }) }));
  assert.equal(r.status, 400);
  assert.match(await r.text(), /blockedRecipients is too long/);
});
