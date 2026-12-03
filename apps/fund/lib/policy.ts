import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { NETWORKS, getNetwork, parseNetwork, type AssetId, type NetworkId } from "./assets";
import { validateAddressFor } from "./chains";
import { deleteKey, readJson, storeKind, writeJson } from "./policy-store";
import { addToLedger, centsToUsd, limitToCents, readLedger, spentCentsSince, trimRecent, usdToCents, type Ledger, type LedgerSpend } from "./ledger";

// ─── Types ───────────────────────────────────────────────────────────────────

export type SpendPolicyInput = {
  agentName?: unknown;
  wallets?: unknown; // [{ network, address }]
  maxPerTransactionUsd?: unknown;
  dailyLimitUsd?: unknown;
  weeklyLimitUsd?: unknown;
  monthlyLimitUsd?: unknown;
  allowedNetworks?: unknown;
  allowedAssets?: unknown;
  allowedRecipients?: unknown;
  blockedRecipients?: unknown;
  requireApprovalAboveUsd?: unknown;
};

export type SpendPolicy = {
  id: string;
  agentName: string;
  wallets: { network: NetworkId; address: string }[];
  maxPerTransactionUsd: number;
  dailyLimitUsd: number | null;
  weeklyLimitUsd: number | null;
  monthlyLimitUsd: number | null;
  allowedNetworks: NetworkId[]; // empty = any supported network
  allowedAssets: AssetId[]; // empty = any supported asset
  allowedRecipients: string[]; // empty = any recipient (unless blocked)
  blockedRecipients: string[];
  requireApprovalAboveUsd: number | null;
  createdAt: string;
  updatedAt: string;
  version: number;
};

type Spend = LedgerSpend;
/**
 * Stored record. `ledger` (hourly integer-cent buckets) is what limits are computed from; `spends` is only the
 * most recent spends for display. Records written before `ledger` existed are converted on read (see lib/ledger.ts).
 */
type Record_ = { policy: SpendPolicy; ownerTokenHash: string; agentTokenHash: string; spends: Spend[]; ledger?: Ledger };

export type Gate = { gate: string; pass: boolean; detail: string };
export type Decision = "allow" | "deny" | "require_approval";

const ALL_ASSETS = [...new Set(NETWORKS.flatMap((n) => n.assets.map((a) => a.id)))] as AssetId[];
const MAX_USD = 1_000_000;
/** Smallest amount /check accepts (one cent). */
export const MIN_CHECK_USD = 0.01;
const DAY = 86_400_000;

// ─── v1 PolicyEngine (@asgcard/pay) ─────────────────────────────────────────
// @asgcard/pay 0.3.0's ESM build and its CJS index don't load on serverless (see docs/DEVELOPMENT_LOG.md),
// so load only the CommonJS policy module by path. Fail-closed if it can't be loaded.
type BudgetPolicy = { maxAmountPerTransaction: number; monthlyBudget: number; allowedDestinations?: string[] };
type Engine = { checkPolicy(amountUsd: number, destination?: string): boolean; recordSpend(n: number): void; getRemainingBudget(): number };
let EngineCtor: (new (p: BudgetPolicy) => Engine) | null | undefined;

export function loadPolicyEngine(): (new (p: BudgetPolicy) => Engine) | null {
  if (EngineCtor !== undefined) return EngineCtor;
  try {
    const req = createRequire(path.join(process.cwd(), "package.json"));
    const dir = path.dirname(req.resolve("@asgcard/pay"));
    EngineCtor = req(path.join(dir, "policy.js")).PolicyEngine;
  } catch {
    EngineCtor = null;
  }
  return EngineCtor ?? null;
}

// ─── Validation ──────────────────────────────────────────────────────────────

const usd = (v: unknown, field: string, { optional = true } = {}): { ok: true; v: number | null } | { ok: false; error: string } => {
  if (v === undefined || v === null || v === "") return optional ? { ok: true, v: null } : { ok: false, error: `${field} is required.` };
  const n = typeof v === "number" ? v : Number(String(v).trim());
  if (!Number.isFinite(n) || n < MIN_CHECK_USD || n > MAX_USD) return { ok: false, error: `${field} must be a USD amount from ${MIN_CHECK_USD} to ${MAX_USD}.` };
  return { ok: true, v: Math.round(n * 100) / 100 };
};

const strList = (v: unknown, max = 50): string[] => {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\s,]+/) : [];
  return [...new Set(arr.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean))].slice(0, max);
};

/** Recipients: blockchain addresses (validated for their network family) or merchant labels / domains (e.g. "api.openai.com"). */
function normRecipient(r: string): string | null {
  const s = r.trim().replace(/[\u0000-\u001f\u007f<>]/g, "").slice(0, 120);
  if (!s) return null;
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) {
    const v = validateAddressFor("evm", s);
    return v.ok ? v.address : null;
  }
  if (/^bc1/i.test(s)) {
    const v = validateAddressFor("bitcoin", s);
    return v.ok ? v.address : null;
  }
  return s.toLowerCase().startsWith("0x") ? null : s.length > 60 ? s : s.toLowerCase().includes(".") ? s.toLowerCase() : s;
}

export function normalizePolicyInput(input: SpendPolicyInput, existing?: SpendPolicy): { ok: true; policy: Omit<SpendPolicy, "id" | "createdAt" | "updatedAt" | "version"> } | { ok: false; error: string } {
  const merged = { ...(existing ?? {}), ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) } as Record<string, unknown>;
  const agentName = typeof merged.agentName === "string" ? merged.agentName.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 64) : "";
  if (!agentName) return { ok: false, error: "agentName is required." };

  const per = usd(merged.maxPerTransactionUsd, "maxPerTransactionUsd", { optional: false });
  if (!per.ok) return per;
  const day = usd(merged.dailyLimitUsd, "dailyLimitUsd");
  if (!day.ok) return day;
  const week = usd(merged.weeklyLimitUsd, "weeklyLimitUsd");
  if (!week.ok) return week;
  const month = usd(merged.monthlyLimitUsd, "monthlyLimitUsd");
  if (!month.ok) return month;
  const appr = usd(merged.requireApprovalAboveUsd, "requireApprovalAboveUsd");
  if (!appr.ok) return appr;

  const networks: NetworkId[] = [];
  for (const n of strList(merged.allowedNetworks, 10)) {
    const p = parseNetwork(n);
    if (!p || p === "stellar") return { ok: false, error: `Unknown network in allowedNetworks: "${n.slice(0, 30)}". Use: ${NETWORKS.map((x) => x.id).join(", ")}.` };
    if (!networks.includes(p)) networks.push(p);
  }
  const assets: AssetId[] = [];
  for (const a of strList(merged.allowedAssets, 10)) {
    const up = a.toUpperCase() as AssetId;
    if (!ALL_ASSETS.includes(up)) return { ok: false, error: `Unknown asset in allowedAssets: "${a.slice(0, 12)}". Use: ${ALL_ASSETS.join(", ")}.` };
    if (!assets.includes(up)) assets.push(up);
  }
  const recips = (field: string) => {
    const out: string[] = [];
    for (const r of strList(merged[field])) {
      const n = normRecipient(r);
      if (!n) return { error: `Invalid entry in ${field}: "${r.slice(0, 40)}".` };
      out.push(n);
    }
    return { out };
  };
  const allowed = recips("allowedRecipients");
  if ("error" in allowed) return { ok: false, error: allowed.error! };
  const blocked = recips("blockedRecipients");
  if ("error" in blocked) return { ok: false, error: blocked.error! };

  const wallets: SpendPolicy["wallets"] = [];
  const rawWallets = Array.isArray(merged.wallets) ? merged.wallets.slice(0, 10) : [];
  for (const w of rawWallets) {
    if (!w || typeof w !== "object") return { ok: false, error: "wallets must be a list of { network, address }." };
    const ww = w as { network?: unknown; address?: unknown };
    const p = parseNetwork(typeof ww.network === "string" ? ww.network : "");
    if (!p || p === "stellar") return { ok: false, error: "Each wallet needs a supported network." };
    const v = validateAddressFor(getNetwork(p).addressKind, typeof ww.address === "string" ? ww.address : "");
    if (!v.ok) return { ok: false, error: `Wallet on ${p}: ${v.error}` };
    wallets.push({ network: p, address: v.address });
  }

  return {
    ok: true,
    policy: {
      agentName,
      wallets,
      maxPerTransactionUsd: per.v!,
      dailyLimitUsd: day.v,
      weeklyLimitUsd: week.v,
      monthlyLimitUsd: month.v,
      allowedNetworks: networks,
      allowedAssets: assets,
      allowedRecipients: allowed.out,
      blockedRecipients: blocked.out,
      requireApprovalAboveUsd: appr.v,
    },
  };
}

// ─── Tokens ──────────────────────────────────────────────────────────────────

const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const token = (prefix: string) => `${prefix}_${randomBytes(24).toString("base64url")}`;
function tokenMatches(given: string | null | undefined, stored: string) {
  if (!given) return false;
  const a = Buffer.from(hash(given), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
export const isPolicyId = (id: string) => /^pol_[A-Za-z0-9_-]{22}$/.test(id);

// ─── CRUD ────────────────────────────────────────────────────────────────────

export async function createPolicy(input: SpendPolicyInput) {
  const n = normalizePolicyInput(input);
  if (!n.ok) return n;
  const now = new Date().toISOString();
  const id = `pol_${randomBytes(16).toString("base64url")}`;
  const ownerToken = token("own");
  const agentToken = token("agt");
  const policy: SpendPolicy = { id, ...n.policy, createdAt: now, updatedAt: now, version: 1 };
  await writeJson<Record_>(id, { policy, ownerTokenHash: hash(ownerToken), agentTokenHash: hash(agentToken), spends: [], ledger: { version: 2, hourlyCents: {} } });
  return { ok: true as const, policy, ownerToken, agentToken, storage: storeKind() };
}

export async function getPolicy(id: string) {
  if (!isPolicyId(id)) return null;
  const r = await readJson<Record_>(id);
  return r ? { ...r.value, etag: r.etag } : null;
}

export async function updatePolicy(id: string, ownerToken: string | null, input: SpendPolicyInput) {
  const r = await getPolicy(id);
  if (!r) return { ok: false as const, status: 404, error: "Policy not found." };
  if (!tokenMatches(ownerToken, r.ownerTokenHash)) return { ok: false as const, status: 401, error: "A valid owner token is required to change this policy." };
  const n = normalizePolicyInput(input, r.policy);
  if (!n.ok) return { ok: false as const, status: 400, error: n.error };
  const policy: SpendPolicy = { ...r.policy, ...n.policy, updatedAt: new Date().toISOString(), version: r.policy.version + 1 };
  const ok = await writeJson<Record_>(id, { policy, ownerTokenHash: r.ownerTokenHash, agentTokenHash: r.agentTokenHash, spends: r.spends, ...(r.ledger ? { ledger: r.ledger } : {}) }, r.etag);
  if (!ok) return { ok: false as const, status: 409, error: "The policy changed at the same time. Try again." };
  return { ok: true as const, policy };
}

export async function removePolicy(id: string, ownerToken: string | null) {
  const r = await getPolicy(id);
  if (!r) return { ok: false as const, status: 404, error: "Policy not found." };
  if (!tokenMatches(ownerToken, r.ownerTokenHash)) return { ok: false as const, status: 401, error: "A valid owner token is required to delete this policy." };
  await deleteKey(id);
  return { ok: true as const };
}

// ─── Evaluation ──────────────────────────────────────────────────────────────

export type PaymentInput = { amountUsd?: unknown; recipient?: unknown; network?: unknown; asset?: unknown; memo?: unknown; record?: unknown };

export function evaluate(policy: SpendPolicy, ledger: Ledger, p: PaymentInput, now = Date.now()) {
  const gates: Gate[] = [];
  const add = (gate: string, pass: boolean, detail: string) => gates.push({ gate, pass, detail });
  const amount = typeof p.amountUsd === "number" ? p.amountUsd : Number(p.amountUsd);
  const recipientRaw = typeof p.recipient === "string" ? p.recipient : "";
  const recipient = normRecipient(recipientRaw) ?? recipientRaw.trim();
  const net = typeof p.network === "string" && p.network ? parseNetwork(p.network) : null;
  const asset = typeof p.asset === "string" && p.asset ? (p.asset.toUpperCase() as AssetId) : null;

  const Engine = loadPolicyEngine();
  if (!Engine) {
    add("policy-engine", false, "The @asgcard/pay PolicyEngine could not be loaded. Fail-closed: payment denied.");
    return { decision: "deny" as Decision, gates, remaining: null };
  }
  // Exact money math: everything below is compared in integer cents. Sub-cent amounts are rejected (security review H1).
  const amountCents = typeof amount === "number" && amount <= MAX_USD ? usdToCents(amount) : null;
  add("amount", amountCents !== null, amountCents !== null ? `$${centsToUsd(amountCents).toFixed(2)}` : `amountUsd must be a number from ${MIN_CHECK_USD} to ${MAX_USD} (USD)`);
  if (amountCents === null) return { decision: "deny" as Decision, gates, remaining: null };

  if (policy.allowedNetworks.length) add("allowed-networks", Boolean(net && net !== "stellar" && policy.allowedNetworks.includes(net)), net ? `${net} ${net !== "stellar" && policy.allowedNetworks.includes(net) ? "is" : "is not"} allowed (${policy.allowedNetworks.join(", ")})` : "network is required by this policy");
  if (policy.allowedAssets.length) add("allowed-assets", Boolean(asset && policy.allowedAssets.includes(asset)), asset ? `${asset} ${policy.allowedAssets.includes(asset) ? "is" : "is not"} allowed (${policy.allowedAssets.join(", ")})` : "asset is required by this policy");
  const blocked = recipient && policy.blockedRecipients.some((b) => b.toLowerCase() === recipient.toLowerCase());
  add("blocked-recipients", !blocked, blocked ? `${recipient} is blocked` : "recipient is not blocked");

  // v1 engine: per-transaction cap + recipient allowlist. ASG Pay Fund is stricter than the engine on one point:
  // with an allowlist set, a payment without a recipient is denied (the engine would let it through).
  const eq = (x: string) => x.toLowerCase() === recipient.toLowerCase();
  const onList = !policy.allowedRecipients.length || Boolean(recipient && policy.allowedRecipients.some(eq));
  const destination = recipient ? policy.allowedRecipients.find(eq) ?? recipient : undefined;
  const perTx = new Engine({ maxAmountPerTransaction: policy.maxPerTransactionUsd, monthlyBudget: MAX_USD * 10, allowedDestinations: policy.allowedRecipients });
  const perTxOk = perTx.checkPolicy(centsToUsd(amountCents), destination);
  const overCap = amountCents > limitToCents(policy.maxPerTransactionUsd);
  add("max-per-transaction", !overCap, `$${centsToUsd(amountCents).toFixed(2)} ${overCap ? ">" : "≤"} $${policy.maxPerTransactionUsd} cap (PolicyEngine)`);
  if (policy.allowedRecipients.length) add("allowed-recipients", onList, recipient ? `${recipient} ${onList ? "is" : "is not"} on the allowlist (PolicyEngine)` : "recipient is required by this policy");
  if (!perTxOk && !overCap && onList) add("policy-engine", false, "PolicyEngine rejected the payment (fail-closed)");

  // Rolling windows, each enforced by its own PolicyEngine budget seeded with what was already spent.
  const remaining: Record<string, number> = {};
  for (const [key, ms, limit] of [["daily", DAY, policy.dailyLimitUsd], ["weekly", 7 * DAY, policy.weeklyLimitUsd], ["monthly", 30 * DAY, policy.monthlyLimitUsd]] as const) {
    if (limit === null) continue;
    const spentCents = spentCentsSince(ledger, ms, now);
    const limitCents = limitToCents(limit);
    // Authoritative check in integer cents; the PolicyEngine must agree too (both have to pass).
    const exactOk = spentCents + amountCents <= limitCents;
    const e = new Engine({ maxAmountPerTransaction: MAX_USD, monthlyBudget: limit });
    if (spentCents > 0) e.recordSpend(centsToUsd(spentCents));
    const ok = exactOk && e.checkPolicy(centsToUsd(amountCents));
    remaining[key] = centsToUsd(Math.max(0, limitCents - spentCents));
    add(`${key}-limit`, ok, `$${centsToUsd(spentCents).toFixed(2)} spent in the last ${key === "daily" ? "24 hours" : key === "weekly" ? "7 days" : "30 days"} + $${centsToUsd(amountCents).toFixed(2)} ${ok ? "≤" : ">"} $${limit} (PolicyEngine)`);
  }

  const failed = gates.some((g) => !g.pass);
  if (failed) return { decision: "deny" as Decision, gates, remaining };
  if (policy.requireApprovalAboveUsd !== null && amountCents > limitToCents(policy.requireApprovalAboveUsd)) {
    add("owner-approval", false, `$${centsToUsd(amountCents).toFixed(2)} > $${policy.requireApprovalAboveUsd}: the owner must approve this payment`);
    return { decision: "require_approval" as Decision, gates, remaining };
  }
  return { decision: "allow" as Decision, gates, remaining };
}

/** Check a proposed payment; with record=true and a valid agent token, an allowed payment is added to the spend ledger. */
export async function checkPayment(id: string, agentToken: string | null, p: PaymentInput) {
  const r = await getPolicy(id);
  if (!r) return { ok: false as const, status: 404, error: "Policy not found." };
  const wantsRecord = p.record === true || p.record === "true";
  if (wantsRecord && !tokenMatches(agentToken, r.agentTokenHash) && !tokenMatches(agentToken, r.ownerTokenHash)) {
    return { ok: false as const, status: 401, error: "Recording a spend requires the agent token (or owner token)." };
  }
  const now = Date.now();
  const ledger = readLedger(r, now);
  const result = evaluate(r.policy, ledger, p, now);
  let recorded = false;
  if (wantsRecord && result.decision === "allow") {
    const cents = usdToCents(typeof p.amountUsd === "number" ? p.amountUsd : Number(p.amountUsd));
    if (cents === null) return { ok: false as const, status: 400, error: "Invalid amountUsd." }; // unreachable: evaluate denied it
    const spend: Spend = { at: new Date(now).toISOString(), amountUsd: centsToUsd(cents), amountCents: cents, recipient: String(p.recipient ?? "").slice(0, 120), network: String(p.network ?? "").slice(0, 20), asset: String(p.asset ?? "").slice(0, 10), ...(typeof p.memo === "string" && p.memo ? { memo: p.memo.slice(0, 140) } : {}) };
    // Totals go into hourly buckets (never truncated inside the 31-day window); `spends` is display-only.
    const ok = await writeJson<Record_>(id, { policy: r.policy, ownerTokenHash: r.ownerTokenHash, agentTokenHash: r.agentTokenHash, spends: trimRecent([...r.spends, spend], now), ledger: addToLedger(ledger, cents, now) }, r.etag);
    if (!ok) return { ok: false as const, status: 409, error: "Another payment was recorded at the same time. Check again." };
    recorded = true;
  }
  return { ok: true as const, policyId: id, decision: result.decision, gates: result.gates, remainingUsd: result.remaining, recorded, enforcedBy: "@asgcard/pay PolicyEngine + ASG Pay Fund gates" };
}

export function publicPolicy(r: { policy: SpendPolicy; spends: Spend[]; ledger?: Ledger }) {
  const now = Date.now();
  const ledger = readLedger(r, now);
  return {
    ...r.policy,
    spent: {
      last24hUsd: centsToUsd(spentCentsSince(ledger, DAY, now)),
      last7dUsd: centsToUsd(spentCentsSince(ledger, 7 * DAY, now)),
      last30dUsd: centsToUsd(spentCentsSince(ledger, 30 * DAY, now)),
      recent: r.spends.slice(-10).reverse(),
    },
    storage: storeKind(),
  };
}

export const ENFORCEMENT_NOTE =
  "ASG Pay Fund does not move money itself. The policy is enforced when the paying agent (or its ASG Pay wallet) calls /check before each payment and only pays on decision=allow; record=true adds the payment to the spend ledger. Funding links (money coming in) are never limited by spend policies.";
