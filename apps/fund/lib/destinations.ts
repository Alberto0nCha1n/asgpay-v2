// Destinations a funding link must never point at (security review M4). Client-safe: no secrets.
// Sending to these addresses loses the funds: token contracts/mints, burn addresses, precompiles,
// system programs and well-known "eater" addresses.
import { NETWORKS, type NetworkId } from "./assets";
import { base58Decode } from "./chains";

const lc = (a: string) => a.toLowerCase();

/** Every stablecoin contract/mint we list, on every network (a token contract is never a wallet). */
const LISTED_TOKEN_CONTRACTS = NETWORKS.flatMap((n) => n.assets.map((a) => a.contract).filter((c): c is string => Boolean(c)));

/** Well-known EVM token contracts not in the asset list (wrapped native coins), keyed by network. */
const EVM_TOKENS: Partial<Record<NetworkId, string[]>> = {
  base: ["0x4200000000000000000000000000000000000006"], // WETH (predeploy)
  ethereum: ["0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"], // WETH
  arbitrum: ["0x82aF49447D8a07e3bd95BD0d56f35241523fBab1"], // WETH
  polygon: ["0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", "0x0000000000000000000000000000000000001010"], // WPOL, POL token
};

/** Burn / placeholder addresses on every EVM network. */
const EVM_BURN = [
  "0x000000000000000000000000000000000000dEaD",
  "0xdEAD000000000000000042069420694206942069",
  "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE", // "native token" placeholder used by DEX aggregators
  "0xFFfFfFffFFfffFFfFFfFFFFFffFFFffffFfFFFfF",
].map(lc);

const EVM_TOKEN_SET = new Set([...LISTED_TOKEN_CONTRACTS.filter((c) => c.startsWith("0x")), ...Object.values(EVM_TOKENS).flat()].map(lc));

const SOLANA_BLOCKED = new Set([
  ...LISTED_TOKEN_CONTRACTS.filter((c) => !c.startsWith("0x")), // USDC (and any listed) mints
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT mint
  "So11111111111111111111111111111111111111112", // wrapped SOL mint
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", // SPL Token program
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", // Token-2022 program
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", // Associated Token Account program
  "1nc1nerator11111111111111111111111111111111", // incinerator (burn)
  "Vote111111111111111111111111111111111111111",
  "Stake11111111111111111111111111111111111111",
  "ComputeBudget111111111111111111111111111111",
  "SysvarRent111111111111111111111111111111111",
  "SysvarC1ock11111111111111111111111111111111",
]);

const BITCOIN_BLOCKED = new Set([
  "1BitcoinEaterAddressDontSendf59kuE",
  "1CounterpartyXXXXXXXXXXXXXXXUWLpVr",
  "1111111111111111111114oLvT2", // hash160 = 0
]);

/** EVM precompiles (0x01–0x11 and 0x100) and OP-stack predeploys (0x4200…00xx). */
function isEvmSystemAddress(a: string): boolean {
  const hex = a.slice(2).toLowerCase();
  if (/^0{37}[0-9a-f]{3}$/.test(hex)) {
    const n = parseInt(hex.slice(-3), 16);
    return n <= 0x11 || n === 0x100;
  }
  return /^42000000000000000000000000000000000000[0-9a-f]{2}$/.test(hex);
}

function bitcoinZeroHash(a: string): boolean {
  if (/^[13]/.test(a)) {
    const raw = base58Decode(a);
    return Boolean(raw && raw.length === 25 && raw.slice(1, 21).every((b) => b === 0));
  }
  // bech32 data part after "bc1" + version char: all "q" (=0) means an all-zero witness program.
  const m = /^bc1[qp]([02-9ac-hj-np-z]+)$/.exec(a.toLowerCase());
  return Boolean(m && /^q+$/.test(m[1].slice(0, -6)));
}

/**
 * Why `address` (already validated and normalised for its network) must not receive a funding link, or null.
 * Applied to every link (REST, MCP, the page, QR codes and card sessions) via resolveTarget.
 */
export function blockedDestination(network: NetworkId, address: string): string | null {
  const net = NETWORKS.find((n) => n.id === network);
  if (!net) return null;
  if (net.addressKind === "evm") {
    const a = lc(address);
    if (EVM_TOKEN_SET.has(a)) return "That address is a token contract, not a wallet. Funds sent to it are lost.";
    if (EVM_BURN.includes(a)) return "That is a burn address. Funds sent to it are lost.";
    if (isEvmSystemAddress(a)) return "That is a system (precompile/predeploy) address, not a wallet.";
    return null;
  }
  if (net.addressKind === "solana") {
    if (SOLANA_BLOCKED.has(address)) return "That address is a token mint or a system program, not a wallet. Funds sent to it are lost.";
    return null;
  }
  if (BITCOIN_BLOCKED.has(address) || bitcoinZeroHash(address)) return "That is a known Bitcoin burn address. Funds sent to it are lost.";
  return null;
}
