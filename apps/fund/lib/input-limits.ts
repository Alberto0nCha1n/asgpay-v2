// Maximum lengths for every externally supplied string (REST, MCP, page params). Client-safe: no secrets.
// Enforced before any parsing so oversized input costs O(1) to reject (security review H2).
export const MAX_LEN = {
  /** Longest real address is ~90 chars (bech32); 128 leaves headroom. */
  address: 128,
  agentName: 64,
  memo: 140,
  /** Recipient address or merchant label/domain in spend policies and checks. */
  recipient: 120,
  /** Policy IDs are `pol_` + 22 chars. */
  policyId: 64,
  /** Owner/agent tokens are `own_`/`agt_` + 32 chars. */
  token: 128,
  network: 40,
  asset: 12,
  amount: 32,
  mode: 16,
} as const;

/** Body size caps (bytes), enforced while streaming, whatever Content-Length or chunked encoding says. */
export const MAX_BODY = {
  mcp: 16 * 1024,
  links: 4 * 1024,
  policy: 8 * 1024,
  check: 4 * 1024,
  wertSession: 2 * 1024,
} as const;

/** True when the value is a string longer than `max` (non-strings are left to the field's own validation). */
export const tooLong = (v: unknown, max: number) => typeof v === "string" && v.length > max;

const LIST_MAX_ITEMS = 50;

function listTooLong(v: unknown, itemMax: number): boolean {
  if (typeof v === "string") return v.length > LIST_MAX_ITEMS * (itemMax + 1);
  if (!Array.isArray(v)) return false;
  return v.length > LIST_MAX_ITEMS || v.some((x) => tooLong(x, itemMax));
}

/** First over-long field in a spend-policy body (REST create/update), or null. */
export function oversizedPolicyField(b: Record<string, unknown>): string | null {
  if (tooLong(b.agentName, MAX_LEN.agentName)) return "agentName";
  for (const k of ["allowedRecipients", "blockedRecipients"]) if (listTooLong(b[k], MAX_LEN.recipient)) return k;
  if (listTooLong(b.allowedNetworks, MAX_LEN.network)) return "allowedNetworks";
  if (listTooLong(b.allowedAssets, MAX_LEN.asset)) return "allowedAssets";
  if (Array.isArray(b.wallets)) {
    if (b.wallets.length > 10) return "wallets";
    for (const w of b.wallets) if (w && typeof w === "object" && (tooLong((w as { address?: unknown }).address, MAX_LEN.address) || tooLong((w as { network?: unknown }).network, MAX_LEN.network))) return "wallets";
  }
  for (const k of ["maxPerTransactionUsd", "dailyLimitUsd", "weeklyLimitUsd", "monthlyLimitUsd", "requireApprovalAboveUsd"]) if (tooLong(b[k], MAX_LEN.amount)) return k;
  return null;
}

/** First over-long field in a /check body, or null. */
export function oversizedPaymentField(b: Record<string, unknown>): string | null {
  if (tooLong(b.recipient, MAX_LEN.recipient)) return "recipient";
  if (tooLong(b.memo, MAX_LEN.memo)) return "memo";
  if (tooLong(b.network, MAX_LEN.network)) return "network";
  if (tooLong(b.asset, MAX_LEN.asset)) return "asset";
  if (tooLong(b.amountUsd, MAX_LEN.amount)) return "amountUsd";
  return null;
}
