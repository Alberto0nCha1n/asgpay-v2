// Spend ledger for spend policies: exact integer-cent accounting in hourly buckets.
//
// Why buckets: the previous ledger kept the last 500 individual spends, so an agent could evict real spends
// by recording many tiny checks (security review H1). Buckets keep a running total per UTC hour for the
// whole longest window (31 days → at most 744 buckets), however many spends are recorded, so nothing inside
// a rolling window is ever dropped. Only a short list of recent spends is kept for display.
//
// Rolling windows count every bucket that overlaps the window, so a spend can count for up to one hour
// longer than the window (stricter, never looser).

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
/** How long buckets are kept: longer than the longest rolling window (30 days). */
export const LEDGER_RETENTION_MS = 31 * DAY_MS;
/** Recent spends kept for display only (they are never used for limits). */
export const RECENT_SPENDS_MAX = 50;
/** Smallest amount a check accepts: one cent. */
export const MIN_SPEND_CENTS = 1;

export type LedgerSpend = { at: string; amountUsd: number; amountCents?: number; recipient: string; network: string; asset: string; memo?: string };
export type Ledger = { version: 2; hourlyCents: Record<string, number> };

/**
 * USD amount → integer cents, rounded UP to the next cent so sub-cent amounts can never be recorded as $0.
 * Returns null for non-finite, non-positive or sub-cent (< $0.01) amounts.
 */
export function usdToCents(amountUsd: number): number | null {
  if (typeof amountUsd !== "number" || !Number.isFinite(amountUsd) || amountUsd <= 0) return null;
  // Remove binary floating-point noise first (e.g. 0.1 + 0.2), then round up to a whole cent.
  const cents = Math.ceil(Math.round(amountUsd * 1e6) / 1e4);
  if (!Number.isSafeInteger(cents) || cents < MIN_SPEND_CENTS) return null;
  // Amounts below one cent are rejected rather than rounded up, so 0.004 is not silently charged as 0.01.
  if (amountUsd < 0.01) return null;
  return cents;
}

/** Limit in USD (2 decimals) → cents. */
export const limitToCents = (usd: number) => Math.round(usd * 100);
export const centsToUsd = (cents: number) => Math.round(cents) / 100;

export const hourKey = (ms: number) => new Date(Math.floor(ms / HOUR_MS) * HOUR_MS).toISOString().slice(0, 13); // "2026-12-02T23"
const keyStart = (k: string) => Date.parse(`${k}:00:00.000Z`);

function prune(hourly: Record<string, number>, now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(hourly)) {
    const start = keyStart(k);
    if (!Number.isFinite(start) || !Number.isSafeInteger(v) || v <= 0) continue;
    if (start + HOUR_MS > now - LEDGER_RETENTION_MS) out[k] = v;
  }
  return out;
}

/**
 * Read the ledger from a stored policy record. Records written before buckets existed only have `spends`
 * (USD floats, at most 500); their totals are converted to buckets so existing limits keep counting them.
 */
export function readLedger(rec: { ledger?: Ledger; spends?: LedgerSpend[] }, now: number): Ledger {
  if (rec.ledger && rec.ledger.version === 2 && rec.ledger.hourlyCents && typeof rec.ledger.hourlyCents === "object") {
    return { version: 2, hourlyCents: prune(rec.ledger.hourlyCents, now) };
  }
  const hourly: Record<string, number> = {};
  for (const s of rec.spends ?? []) {
    const at = Date.parse(s.at);
    if (!Number.isFinite(at)) continue;
    const cents = Number.isSafeInteger(s.amountCents) ? (s.amountCents as number) : Math.round(Number(s.amountUsd) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0) continue;
    const k = hourKey(at);
    hourly[k] = (hourly[k] ?? 0) + cents;
  }
  return { version: 2, hourlyCents: prune(hourly, now) };
}

/** Cents spent in buckets that overlap (now - windowMs, now]. */
export function spentCentsSince(ledger: Ledger, windowMs: number, now: number): number {
  let total = 0;
  for (const [k, v] of Object.entries(ledger.hourlyCents)) {
    const start = keyStart(k);
    if (start + HOUR_MS > now - windowMs && start <= now) total += v;
  }
  return total;
}

/** Add a spend to the ledger (returns a new ledger; never drops anything inside the retention window). */
export function addToLedger(ledger: Ledger, cents: number, at: number): Ledger {
  const hourly = prune(ledger.hourlyCents, at);
  const k = hourKey(at);
  hourly[k] = (hourly[k] ?? 0) + cents;
  return { version: 2, hourlyCents: hourly };
}

/** Keep the last RECENT_SPENDS_MAX spends for display, newest last. */
export function trimRecent(spends: LedgerSpend[], now: number): LedgerSpend[] {
  return spends.filter((s) => now - Date.parse(s.at) < LEDGER_RETENTION_MS).slice(-RECENT_SPENDS_MAX);
}
