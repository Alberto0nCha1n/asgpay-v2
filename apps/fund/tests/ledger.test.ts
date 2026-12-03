// Security review H1: an agent must not be able to reset its own rolling spend limits.
// Run: npm test (node --test with type stripping; no network, in-memory policy store).
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.BLOB_READ_WRITE_TOKEN; // always the in-memory store in tests, never a real Blob store

const { checkPayment, createPolicy, evaluate, getPolicy, publicPolicy } = await import("@/lib/policy");
const { addToLedger, readLedger, spentCentsSince, usdToCents, HOUR_MS, DAY_MS } = await import("@/lib/ledger");
const { writeJson } = await import("@/lib/policy-store");

async function newPolicy(extra: Record<string, unknown> = {}) {
  const r = await createPolicy({ agentName: "test-agent", maxPerTransactionUsd: 100, dailyLimitUsd: 100, ...extra });
  assert.ok(r.ok);
  return r as Extract<typeof r, { ok: true }>;
}
const check = (id: string, token: string, amountUsd: unknown, record = true) => checkPayment(id, token, { amountUsd, record, recipient: "api.example.com" });

test("usdToCents: integer cents, rounds up, rejects sub-cent / invalid", () => {
  assert.equal(usdToCents(0.01), 1);
  assert.equal(usdToCents(0.1 + 0.2), 30);
  assert.equal(usdToCents(19.99), 1999);
  assert.equal(usdToCents(0.015), 2); // rounded UP, never down
  assert.equal(usdToCents(0.004), null);
  assert.equal(usdToCents(0.009999), null);
  assert.equal(usdToCents(0), null);
  assert.equal(usdToCents(-1), null);
  assert.equal(usdToCents(Number.NaN), null);
  assert.equal(usdToCents(Number.POSITIVE_INFINITY), null);
});

test("H1 regression: 500 sub-cent checks cannot evict real spends (exact sequence from the review)", async () => {
  const { policy, agentToken } = await newPolicy();
  const first = await check(policy.id, agentToken, 99);
  assert.ok(first.ok && first.decision === "allow" && first.recorded);
  for (let i = 0; i < 500; i++) {
    const r = await check(policy.id, agentToken, 0.004);
    assert.ok(r.ok);
    assert.equal(r.decision, "deny", "sub-cent amounts must be denied");
    assert.equal(r.recorded, false);
  }
  const after = await check(policy.id, agentToken, 95);
  assert.ok(after.ok);
  assert.equal(after.decision, "deny", "the $95 payment must still be over the $100 daily limit");
  assert.ok(after.gates.some((g) => g.gate === "daily-limit" && !g.pass));
  const stored = await getPolicy(policy.id);
  assert.equal(publicPolicy(stored!).spent.last24hUsd, 99);
});

test("H1 regression: >500 legitimate one-cent spends are all counted (no truncation)", async () => {
  const { policy, agentToken } = await newPolicy();
  assert.equal((await check(policy.id, agentToken, 90)).ok, true);
  for (let i = 0; i < 600; i++) {
    const r = await check(policy.id, agentToken, 0.01);
    assert.ok(r.ok && r.decision === "allow" && r.recorded, `spend ${i} should be allowed`);
  }
  const stored = await getPolicy(policy.id);
  assert.equal(publicPolicy(stored!).spent.last24hUsd, 96); // 90 + 600 × 0.01, exact
  assert.ok(stored!.spends.length <= 50, "only a short display list is kept");
  const r = await check(policy.id, agentToken, 5);
  assert.ok(r.ok);
  assert.equal(r.decision, "deny");
  const ok = await check(policy.id, agentToken, 4);
  assert.ok(ok.ok && ok.decision === "allow");
});

test("exact cent boundary: $99.99 + $0.01 fits a $100 limit, the next cent does not", async () => {
  const { policy, agentToken } = await newPolicy();
  assert.equal((await check(policy.id, agentToken, 99.99)).ok, true);
  const a = await check(policy.id, agentToken, 0.01);
  assert.ok(a.ok && a.decision === "allow");
  const b = await check(policy.id, agentToken, 0.01);
  assert.ok(b.ok && b.decision === "deny");
});

test("REST-style string amounts and non-numbers are handled; sub-cent strings are denied", async () => {
  const { policy, agentToken } = await newPolicy();
  const s = await check(policy.id, agentToken, "12.50");
  assert.ok(s.ok && s.decision === "allow");
  for (const bad of ["0.004", "abc", "", null, "1e9", -5]) {
    const r = await check(policy.id, agentToken, bad);
    assert.ok(r.ok && r.decision === "deny" && !r.recorded, `amount ${String(bad)} must be denied`);
  }
});

test("rolling windows: buckets age out after the window (+ at most one hour), weekly/monthly still count", () => {
  const now = Date.UTC(2026, 11, 2, 15, 30);
  let ledger = readLedger({ spends: [] }, now);
  ledger = addToLedger(ledger, 5000, now - 25 * HOUR_MS); // 25h ago: outside 24h even with the 1h bucket slack
  ledger = addToLedger(ledger, 1000, now - 23 * HOUR_MS);
  ledger = addToLedger(ledger, 700, now - 6 * DAY_MS);
  ledger = addToLedger(ledger, 300, now - 29 * DAY_MS);
  assert.equal(spentCentsSince(ledger, DAY_MS, now), 1000);
  assert.equal(spentCentsSince(ledger, 7 * DAY_MS, now), 6700);
  assert.equal(spentCentsSince(ledger, 30 * DAY_MS, now), 7000);
  // Older than 31 days is pruned on the next write: three days later the 29-day-old $3 is gone, the rest stays.
  const later = addToLedger(ledger, 1, now + 3 * DAY_MS);
  assert.equal(spentCentsSince(later, 40 * DAY_MS, now + 3 * DAY_MS), 1 + 5000 + 1000 + 700);
});

test("bucket count is bounded (≤ 31 days × 24 hours) no matter how many spends", () => {
  const now = Date.UTC(2026, 11, 2);
  let ledger = readLedger({}, now);
  for (let i = 0; i < 5000; i++) ledger = addToLedger(ledger, 1, now - (i % 800) * HOUR_MS + i);
  assert.ok(Object.keys(ledger.hourlyCents).length <= 31 * 24 + 1);
});

test("back-compat: a policy stored before buckets (legacy float `spends`) keeps counting its spends", async () => {
  const { policy, agentToken } = await newPolicy();
  const stored = await getPolicy(policy.id);
  const now = Date.now();
  const legacy = {
    policy: stored!.policy,
    ownerTokenHash: stored!.ownerTokenHash,
    agentTokenHash: stored!.agentTokenHash,
    spends: [
      { at: new Date(now - 2 * HOUR_MS).toISOString(), amountUsd: 60.1, recipient: "a", network: "base", asset: "USDC" },
      { at: new Date(now - 3 * HOUR_MS).toISOString(), amountUsd: 20.2, recipient: "b", network: "base", asset: "USDC" },
      { at: new Date(now - 40 * DAY_MS).toISOString(), amountUsd: 999, recipient: "c", network: "base", asset: "USDC" },
    ],
  };
  await writeJson(policy.id, legacy); // no `ledger` field, as written by the old code
  const r = await getPolicy(policy.id);
  assert.equal(publicPolicy(r!).spent.last24hUsd, 80.3);
  const deny = await check(policy.id, agentToken, 20);
  assert.ok(deny.ok && deny.decision === "deny");
  const allow = await check(policy.id, agentToken, 19.7);
  assert.ok(allow.ok && allow.decision === "allow" && allow.recorded);
  const migrated = await getPolicy(policy.id);
  assert.equal(migrated!.ledger?.version, 2);
  assert.equal(publicPolicy(migrated!).spent.last24hUsd, 100);
});

test("dry runs (record=false) never write to the ledger", async () => {
  const { policy, agentToken } = await newPolicy();
  for (let i = 0; i < 20; i++) await check(policy.id, agentToken, 10, false);
  const r = await getPolicy(policy.id);
  assert.equal(publicPolicy(r!).spent.last24hUsd, 0);
});

test("evaluate is pure and exact: per-transaction cap and approval threshold use cents", () => {
  const policy = { id: "pol_x", agentName: "x", wallets: [], maxPerTransactionUsd: 10.1, dailyLimitUsd: null, weeklyLimitUsd: null, monthlyLimitUsd: null, allowedNetworks: [], allowedAssets: [], allowedRecipients: [], blockedRecipients: [], requireApprovalAboveUsd: 5.05, createdAt: "", updatedAt: "", version: 1 };
  const ledger = readLedger({}, Date.now());
  assert.equal(evaluate(policy, ledger, { amountUsd: 10.1 }).decision, "require_approval");
  assert.equal(evaluate(policy, ledger, { amountUsd: 10.11 }).decision, "deny");
  assert.equal(evaluate(policy, ledger, { amountUsd: 5.05 }).decision, "allow");
  assert.equal(evaluate(policy, ledger, { amountUsd: 0.009 }).decision, "deny");
});

test("policy limits below one cent are rejected", async () => {
  const r = await createPolicy({ agentName: "x", maxPerTransactionUsd: 0.004 });
  assert.equal(r.ok, false);
});
