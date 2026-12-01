// Shared (client + server) validation for ASG Pay funding links. No secrets here.
import { keccak_256 } from "@noble/hashes/sha3";
import { bytesToHex } from "@noble/hashes/utils";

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
