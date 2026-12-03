// ASG Pay v2 demo state. Per-session (each chat = an anonymous DEMO user), stored with eve defineState.
// DEMO mode: card issuing and 402 settlement are simulated. Policy checks use the REAL PolicyEngine
// from @asgcard/pay. Wallet addresses are real Base Sepolia addresses. Never real funds.
import { defineState } from "eve/context";

// Local dev only: load project-root .env.local (plain fs path; never new URL(..., import.meta.url)).
try { if (!process.env.WERT_SANDBOX_PARTNER_ID && !process.env.VERCEL) (process as any).loadEnvFile?.([process.env.ASGPAY_ROOT ?? process.cwd(), ".env" + ".local"].join("/")); } catch {}

export const DEMO = process.env.ASGPAY_MODE !== "testnet";
export const NETWORK: "base-sepolia" | "base" = process.env.ASGPAY_NETWORK === "base" ? "base" : "base-sepolia";
export const BASE_NETWORKS = ["base-sepolia", "base"] as const;
export const CAIP2 = NETWORK === "base" ? "eip155:8453" : "eip155:84532";

export type Card = { id: string; last4: string; label: string; balanceUsd: number; status: "active" | "frozen"; network: string };
export type Policy = { maxAmountPerTransaction: number; monthlyBudget: number; allowedChains: string[]; allowedDestinations?: string[] };
export type Tx = { id: string; amountUsd: number; to: string; resource: string; status: string; txHash: string; at: string };
export type Wallet = { address: string; chain: string; caip2: string; persistentKey?: boolean };
export type State = { demoUser: string; wallet?: Wallet; card?: Card; policy: Policy; spentUsd: number; txs: Tx[] };

export const rid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

export const asgpay = defineState<State>("asgpay.demo", () => ({
  demoUser: rid("demo_user"),
  policy: { maxAmountPerTransaction: 5, monthlyBudget: 20, allowedChains: [NETWORK] },
  spentUsd: 0,
  txs: [],
}));
export const getState = (): State => JSON.parse(JSON.stringify(asgpay.get()));
export const setState = (fn: (s: State) => State) => asgpay.update((s) => fn(JSON.parse(JSON.stringify(s))));

// @asgcard/pay 0.3.0: its ESM build has extensionless imports, and its CJS index pulls in Solana deps
// that break on serverless (require of ESM uuid). Load just the CJS modules we use, by file path.
export async function loadPay(): Promise<any> {
  const { createRequire } = await import("node:module");
  const path = await import("node:path");
  const req = createRequire(import.meta.url);
  const dir = path.dirname(req.resolve("@asgcard/pay"));
  return {
    PolicyEngine: req(path.join(dir, "policy.js")).PolicyEngine,
    get EvmPaymentAdapter() { return req(path.join(dir, "adapters", "evm.js")).EvmPaymentAdapter; },
  };
}

export async function ensureWallet(): Promise<Wallet> {
  const cur = getState().wallet;
  if (cur) return cur;
  const pk = process.env.AGENT_EVM_PRIVATE_KEY as `0x${string}` | undefined;
  let address: string;
  let caip2 = CAIP2;
  try {
    const { EvmPaymentAdapter } = await loadPay();
    const adapter = new EvmPaymentAdapter({ chain: NETWORK, asset: "USDC", ...(pk ? { privateKey: pk } : {}) });
    address = adapter.getAddress();
    caip2 = adapter.caip2Id;
  } catch {
    const { privateKeyToAccount, generatePrivateKey } = await import("viem/accounts");
    address = privateKeyToAccount(pk ?? generatePrivateKey()).address;
  }
  const wallet: Wallet = { address, chain: NETWORK, caip2, persistentKey: Boolean(pk) };
  setState((s) => ({ ...s, wallet }));
  return wallet;
}

// Rebuild the real PolicyEngine from session state each call (it isn't serializable).
export async function getEngine() {
  const s = getState();
  const { PolicyEngine } = await loadPay();
  const e = new PolicyEngine({
    maxAmountPerTransaction: s.policy.maxAmountPerTransaction,
    monthlyBudget: s.policy.monthlyBudget,
    allowedDestinations: s.policy.allowedDestinations,
  });
  if (s.spentUsd) e.recordSpend(s.spentUsd);
  return e;
}
