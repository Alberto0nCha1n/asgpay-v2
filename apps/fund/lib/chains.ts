// Shared (client + server) validation for ASG Pay funding links. No secrets here.
import { keccak_256 } from "@noble/hashes/sha3";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import { MAX_LEN } from "./input-limits";

/** Circle's native USDC on Base mainnet (developers.circle.com/stablecoins/usdc-contract-addresses). */
export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const BASE_CHAIN_ID = 8453;
export const USDC_DECIMALS = 6;

export type ChainId = "base" | "stellar";

/** Normalise toChain / network params. Unknown → null. */
export function parseChain(raw: string | null | undefined): ChainId | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (["base", "base-mainnet", "base_mainnet", "8453", "eip155:8453"].includes(v)) return "base";
  if (["stellar", "xlm", "stellar-mainnet", "pubnet"].includes(v)) return "stellar";
  return null;
}

export function toChecksumAddress(addr: string): string {
  const lower = addr.toLowerCase().replace(/^0x/, "");
  const hash = bytesToHex(keccak_256(new TextEncoder().encode(lower)));
  let out = "0x";
  for (let i = 0; i < 40; i++) out += parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  return out;
}

export type AddressCheck = { ok: true; address: string } | { ok: false; error: string };

/** EIP-55: all-lowercase (or all-uppercase) is accepted; mixed case must match the checksum. */
export function validateEvmAddress(raw: string | null | undefined): AddressCheck {
  if ((raw ?? "").length > MAX_LEN.address) return TOO_LONG;
  const a = (raw ?? "").trim();
  if (!a) return { ok: false, error: "Missing destination address (?toAddress=0x…)." };
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) return { ok: false, error: "Not a valid Base address: expected 0x followed by 40 hex characters." };
  if (/^0x0{40}$/.test(a)) return { ok: false, error: "The zero address cannot receive funds." };
  const body = a.slice(2);
  const sum = toChecksumAddress(a);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return { ok: true, address: sum };
  if (a !== sum) return { ok: false, error: "Address checksum (EIP-55) does not match. Check the address for typos." };
  return { ok: true, address: sum };
}

export function isStellarAddress(raw: string | null | undefined) {
  return /^G[A-Z2-7]{55}$/.test((raw ?? "").trim().toUpperCase());
}

export type Limits = { min: number; max: number };

export function validateAmount(raw: string | number | null | undefined, limits: Limits): { ok: true; amount: number } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === "") return { ok: false, error: "Enter an amount." };
  const s = String(raw).trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return { ok: false, error: "Amount must be a number with at most 2 decimals." };
  const n = Number(s);
  if (!Number.isFinite(n) || n < limits.min || n > limits.max) return { ok: false, error: `Amount must be between $${limits.min} and $${limits.max}.` };
  return { ok: true, amount: n };
}

export function shortAddress(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

/** EIP-681 ERC-20 transfer URI for USDC on Base. */
export function eip681UsdcTransfer(to: string, amount: number | null) {
  const base = `ethereum:${BASE_USDC}@${BASE_CHAIN_ID}/transfer?address=${to}`;
  if (amount === null) return base;
  const units = BigInt(Math.round(amount * 100)) * 10n ** BigInt(USDC_DECIMALS - 2);
  return `${base}&uint256=${units.toString()}`;
}

export function sanitizeAgentName(raw: string | null | undefined) {
  const s = (raw ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 64);
  return s || "AI Agent";
}

// ─── Multi-network address validation ────────────────────────────────────────

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Base58 (Bitcoin alphabet) decode. Returns null on invalid characters. */
export function base58Decode(s: string): Uint8Array | null {
  // BigInt decoding is O(n²): never decode anything longer than an address (security review H2).
  if (!s || s.length > MAX_LEN.address) return null;
  let n = 0n;
  for (const c of s) {
    const i = B58.indexOf(c);
    if (i < 0) return null;
    n = n * 58n + BigInt(i);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const c of s) {
    if (c !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(values: number[]) {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const b = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((b >> i) & 1) chk ^= G[i];
  }
  return chk;
}
function hrpExpand(hrp: string) {
  const out: number[] = [];
  for (const c of hrp) out.push(c.charCodeAt(0) >> 5);
  out.push(0);
  for (const c of hrp) out.push(c.charCodeAt(0) & 31);
  return out;
}
function convertBits(data: number[], from: number, to: number) {
  let acc = 0, bits = 0;
  const out: number[] = [];
  const maxv = (1 << to) - 1;
  for (const v of data) {
    acc = (acc << from) | v;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & maxv);
    }
  }
  if (bits >= from || ((acc << (to - bits)) & maxv)) return null;
  return out;
}

/** BIP-173 / BIP-350 segwit address check for mainnet (hrp "bc"). */
function validSegwit(addr: string): boolean {
  if (addr !== addr.toLowerCase() && addr !== addr.toUpperCase()) return false;
  const a = addr.toLowerCase();
  const pos = a.lastIndexOf("1");
  if (pos < 1 || pos + 7 > a.length || a.length > 90) return false;
  const hrp = a.slice(0, pos);
  if (hrp !== "bc") return false;
  const data: number[] = [];
  for (const c of a.slice(pos + 1)) {
    const d = BECH32.indexOf(c);
    if (d < 0) return false;
    data.push(d);
  }
  const check = polymod([...hrpExpand(hrp), ...data]);
  const version = data[0];
  // BIP-173: witness v0 uses bech32 (const 1). BIP-350: v1+ uses bech32m (const 0x2bc830a3).
  if (version === 0 ? check !== 1 : check !== 0x2bc830a3) return false;
  if (version > 16) return false;
  const prog = convertBits(data.slice(1, -6), 5, 8);
  if (!prog || prog.length < 2 || prog.length > 40) return false;
  if (version === 0 && prog.length !== 20 && prog.length !== 32) return false;
  if (version === 1 && prog.length !== 32) return false;
  return true;
}

/** Base58Check P2PKH (1…) / P2SH (3…) on mainnet. */
function validBase58Btc(addr: string): boolean {
  const raw = base58Decode(addr);
  if (!raw || raw.length !== 25) return false;
  if (raw[0] !== 0x00 && raw[0] !== 0x05) return false;
  const sum = sha256(sha256(raw.slice(0, 21)));
  for (let i = 0; i < 4; i++) if (sum[i] !== raw[21 + i]) return false;
  return true;
}

const TOO_LONG: AddressCheck = { ok: false, error: `Address is too long (max ${MAX_LEN.address} characters).` };

export function validateBitcoinAddress(raw: string | null | undefined): AddressCheck {
  if ((raw ?? "").length > MAX_LEN.address) return TOO_LONG;
  const a = (raw ?? "").trim();
  if (a.length > 90) return { ok: false, error: "Not a valid Bitcoin address: too long." };
  if (!a) return { ok: false, error: "Missing destination address (?toAddress=…)." };
  if (/^(tb1|bcrt1|[mn2])/i.test(a)) return { ok: false, error: "That looks like a Bitcoin testnet address. Only Bitcoin mainnet addresses are supported." };
  if (/^bc1/i.test(a)) {
    if (!validSegwit(a)) return { ok: false, error: "Not a valid Bitcoin address: the bech32/bech32m checksum or length is wrong." };
    return { ok: true, address: a.toLowerCase() };
  }
  if (/^[13]/.test(a)) {
    if (!validBase58Btc(a)) return { ok: false, error: "Not a valid Bitcoin address: the Base58Check checksum is wrong." };
    return { ok: true, address: a };
  }
  return { ok: false, error: "Not a valid Bitcoin address: expected bc1q… (SegWit), bc1p… (Taproot), 1… or 3…." };
}

export function validateSolanaAddress(raw: string | null | undefined): AddressCheck {
  if ((raw ?? "").length > MAX_LEN.address) return TOO_LONG;
  const a = (raw ?? "").trim();
  if (!a) return { ok: false, error: "Missing destination address (?toAddress=…)." };
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return { ok: false, error: "Not a valid Solana address: expected a base58 public key." };
  const b = base58Decode(a);
  if (!b || b.length !== 32) return { ok: false, error: "Not a valid Solana address: it must decode to 32 bytes." };
  if (b.every((x) => x === 0)) return { ok: false, error: "The Solana system program address cannot receive funds." };
  return { ok: true, address: a };
}

export function validateAddressFor(kind: "evm" | "solana" | "bitcoin", raw: string | null | undefined): AddressCheck {
  if ((raw ?? "").length > MAX_LEN.address) return TOO_LONG;
  if (kind === "bitcoin") return validateBitcoinAddress(raw);
  if (kind === "solana") return validateSolanaAddress(raw);
  const r = validateEvmAddress(raw);
  if (!r.ok) return { ok: false, error: r.error.replace("Not a valid Base address", "Not a valid EVM address") };
  return r;
}

/** Best-effort guess of the network family from an address (used when toChain is omitted). */
export function guessAddressKind(raw: string | null | undefined): "evm" | "solana" | "bitcoin" | "stellar" | null {
  if ((raw ?? "").length > MAX_LEN.address) return null;
  const a = (raw ?? "").trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return "evm";
  if (/^G[A-Z2-7]{55}$/.test(a.toUpperCase()) && a === a.toUpperCase()) return "stellar";
  if (/^(bc1|[13])/i.test(a) && validateBitcoinAddress(a).ok) return "bitcoin";
  if (validateSolanaAddress(a).ok) return "solana";
  return null;
}

/** Scale a decimal amount string to integer base units. */
export function toUnits(amount: number, decimals: number) {
  const [i, f = ""] = amount.toFixed(Math.min(decimals, 8)).split(".");
  return (BigInt(i) * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0")).toString();
}

export type PaymentUriInput = { kind: "evm" | "solana" | "bitcoin"; chainId?: number; to: string; contract?: string; decimals: number; amount: number | null };

/**
 * Wallet payment URI: EIP-681 (EVM native or ERC-20), BIP-21 (Bitcoin), Solana Pay.
 * `amount` is in units of the asset; pass null to let the payer choose (non-stable assets).
 */
export function paymentUri(p: PaymentUriInput) {
  if (p.kind === "bitcoin") return `bitcoin:${p.to}${p.amount !== null ? `?amount=${p.amount}` : ""}`;
  if (p.kind === "solana") {
    const q = new URLSearchParams();
    if (p.amount !== null) q.set("amount", String(p.amount));
    if (p.contract) q.set("spl-token", p.contract);
    const s = q.toString();
    return `solana:${p.to}${s ? `?${s}` : ""}`;
  }
  if (p.contract) {
    const base = `ethereum:${p.contract}@${p.chainId}/transfer?address=${p.to}`;
    return p.amount === null ? base : `${base}&uint256=${toUnits(p.amount, p.decimals)}`;
  }
  return `ethereum:${p.to}@${p.chainId}${p.amount !== null ? `?value=${toUnits(p.amount, p.decimals)}` : ""}`;
}
