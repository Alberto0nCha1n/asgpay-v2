// Supported networks and assets for ASG Pay funding links. Client-safe: no secrets.
//
// Card (Wert) commodity/network codes come from Wert's "Supported coins and blockchains" page:
// https://docs.wert.io/docs/supported-coins-and-blockchains
// Wert's sandbox has no Bitcoin and no USDC/USDT on these networks; it uses its Test Token (TT)
// or the testnet native coin instead (same page, "Sandbox" table).
// Token contracts are the issuers' official deployments (Circle USDC, Tether USDT).

export type NetworkId = "base" | "ethereum" | "arbitrum" | "polygon" | "solana" | "bitcoin";
export type AssetId = "USDC" | "USDT" | "ETH" | "POL" | "SOL" | "BTC";
export type AddressKind = "evm" | "solana" | "bitcoin";

export type WertCode = { commodity: string; network: string };

export type AssetDef = {
  id: AssetId;
  name: string;
  /** Stablecoin pegged 1:1 to USD: a USD amount can be pre-filled for crypto transfers. */
  stable: boolean;
  decimals: number;
  /** Token contract / mint. Absent for the network's native coin. */
  contract?: string;
  /** Wert production commodity/network. */
  wert: WertCode;
  /** Wert sandbox equivalent, or null when the sandbox has nothing for this network. */
  wertSandbox: WertCode | null;
  /** Wert minimum card amount in USD for this asset, if higher than the app minimum. */
  wertMinUsd?: number;
  /** Production card checkout verified end-to-end (widget opened, stopped before payment). See docs/DEVELOPMENT_LOG.md. */
  wertProductionVerified?: boolean;
};

export type NetworkDef = {
  id: NetworkId;
  name: string;
  addressKind: AddressKind;
  chainId?: number;
  caip2: string;
  explorerAddress: (a: string) => string;
  explorerToken?: (c: string) => string;
  sandboxLabel: string | null;
  assets: AssetDef[];
};

const evmScan = (host: string) => ({
  explorerAddress: (a: string) => `https://${host}/address/${a}`,
  explorerToken: (c: string) => `https://${host}/token/${c}`,
});

export const NETWORKS: NetworkDef[] = [
  {
    id: "base",
    name: "Base",
    addressKind: "evm",
    chainId: 8453,
    caip2: "eip155:8453",
    ...evmScan("basescan.org"),
    sandboxLabel: "Base Sepolia",
    assets: [
      { id: "USDC", name: "USD Coin", stable: true, decimals: 6, contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", wert: { commodity: "USDC", network: "base" }, wertSandbox: { commodity: "TT", network: "base_sepolia" }, wertProductionVerified: true },
      { id: "ETH", name: "Ether", stable: false, decimals: 18, wert: { commodity: "ETH", network: "base" }, wertSandbox: { commodity: "ETH", network: "base_sepolia" } },
    ],
  },
  {
    id: "bitcoin",
    name: "Bitcoin",
    addressKind: "bitcoin",
    caip2: "bip122:000000000019d6689c085ae165831e93",
    explorerAddress: (a) => `https://mempool.space/address/${a}`,
    sandboxLabel: null,
    assets: [
      { id: "BTC", name: "Bitcoin", stable: false, decimals: 8, wert: { commodity: "BTC", network: "bitcoin" }, wertSandbox: null, wertMinUsd: 30 },
    ],
  },
  {
    id: "ethereum",
    name: "Ethereum",
    addressKind: "evm",
    chainId: 1,
    caip2: "eip155:1",
    ...evmScan("etherscan.io"),
    sandboxLabel: "Sepolia",
    assets: [
      { id: "USDC", name: "USD Coin", stable: true, decimals: 6, contract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", wert: { commodity: "USDC", network: "ethereum" }, wertSandbox: { commodity: "TT", network: "sepolia" } },
      { id: "ETH", name: "Ether", stable: false, decimals: 18, wert: { commodity: "ETH", network: "ethereum" }, wertSandbox: { commodity: "ETH", network: "sepolia" } },
      { id: "USDT", name: "Tether USD", stable: true, decimals: 6, contract: "0xdAC17F958D2ee523a2206206994597C13D831ec7", wert: { commodity: "USDT", network: "ethereum" }, wertSandbox: { commodity: "TT", network: "sepolia" } },
    ],
  },
  {
    id: "arbitrum",
    name: "Arbitrum",
    addressKind: "evm",
    chainId: 42161,
    caip2: "eip155:42161",
    ...evmScan("arbiscan.io"),
    sandboxLabel: "Arbitrum Sepolia",
    assets: [
      { id: "USDC", name: "USD Coin", stable: true, decimals: 6, contract: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", wert: { commodity: "USDC", network: "arbitrum" }, wertSandbox: { commodity: "TT", network: "arbitrum_sepolia" } },
      { id: "ETH", name: "Ether", stable: false, decimals: 18, wert: { commodity: "ETH", network: "arbitrum" }, wertSandbox: { commodity: "ETH", network: "arbitrum_sepolia" } },
    ],
  },
  {
    id: "polygon",
    name: "Polygon",
    addressKind: "evm",
    chainId: 137,
    caip2: "eip155:137",
    ...evmScan("polygonscan.com"),
    sandboxLabel: "Polygon Amoy",
    assets: [
      { id: "USDC", name: "USD Coin", stable: true, decimals: 6, contract: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", wert: { commodity: "USDC", network: "polygon" }, wertSandbox: { commodity: "TT", network: "amoy" } },
      { id: "POL", name: "POL", stable: false, decimals: 18, wert: { commodity: "POL", network: "polygon" }, wertSandbox: { commodity: "POL", network: "amoy" } },
      { id: "USDT", name: "Tether USD", stable: true, decimals: 6, contract: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", wert: { commodity: "USDT", network: "polygon" }, wertSandbox: { commodity: "TT", network: "amoy" } },
    ],
  },
  {
    id: "solana",
    name: "Solana",
    addressKind: "solana",
    caip2: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
    explorerAddress: (a) => `https://solscan.io/account/${a}`,
    explorerToken: (c) => `https://solscan.io/token/${c}`,
    sandboxLabel: "Wert sandbox (Solana test)",
    assets: [
      { id: "USDC", name: "USD Coin", stable: true, decimals: 6, contract: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", wert: { commodity: "USDC", network: "solana" }, wertSandbox: { commodity: "TT", network: "solana" } },
      { id: "SOL", name: "Solana", stable: false, decimals: 9, wert: { commodity: "SOL", network: "solana" }, wertSandbox: { commodity: "SOL", network: "solana" } },
    ],
  },
];

export const DEFAULT_NETWORK: NetworkId = "base";
export const DEFAULT_ASSET: AssetId = "USDC";

export function getNetwork(id: NetworkId): NetworkDef {
  return NETWORKS.find((n) => n.id === id)!;
}

export function getAsset(network: NetworkId, asset: string): AssetDef | null {
  return getNetwork(network).assets.find((a) => a.id === asset.toUpperCase()) ?? null;
}

const NETWORK_ALIASES: Record<string, NetworkId> = {
  base: "base", "base-mainnet": "base", base_mainnet: "base", "8453": "base", "eip155:8453": "base",
  ethereum: "ethereum", eth: "ethereum", mainnet: "ethereum", "ethereum-mainnet": "ethereum", "1": "ethereum", "eip155:1": "ethereum",
  arbitrum: "arbitrum", "arbitrum-one": "arbitrum", arb: "arbitrum", "42161": "arbitrum", "eip155:42161": "arbitrum",
  polygon: "polygon", matic: "polygon", "polygon-pos": "polygon", "137": "polygon", "eip155:137": "polygon",
  solana: "solana", sol: "solana", "solana-mainnet": "solana", "solana:5eykt4usfv8p8njdtrepy1vzqkqzkvdp": "solana",
  bitcoin: "bitcoin", btc: "bitcoin", "bitcoin-mainnet": "bitcoin", "bip122:000000000019d6689c085ae165831e93": "bitcoin",
};

export type ParsedChain = NetworkId | "stellar" | null;

/** Normalise toChain / network params. Unknown → null. */
export function parseNetwork(raw: string | null | undefined): ParsedChain {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (["stellar", "xlm", "stellar-mainnet", "pubnet"].includes(v)) return "stellar";
  return NETWORK_ALIASES[v] ?? null;
}

/** Public summary of what can be funded (used by /api/assets, docs and MCP).
 *  `cardInProduction(network, asset)` says whether production card checkout is actually offered for a pair
 *  (server-side config: verified pairs, WERT_PRODUCTION_PAIRS, WERT_BTC_ENABLED). Nothing else is claimed. */
export function supportedSummary(opts: { cardInProduction: (network: NetworkId, asset: AssetId) => boolean }) {
  return NETWORKS.map((n) => ({
    network: n.name,
    id: n.id,
    caip2: n.caip2,
    ...(n.chainId ? { chainId: n.chainId } : {}),
    addressFormat: n.addressKind === "evm" ? "0x… (EVM, EIP-55 checksum or lowercase)" : n.addressKind === "bitcoin" ? "Bitcoin mainnet: bc1q… (SegWit), bc1p… (Taproot), 1… or 3…" : "Solana base58 public key",
    assets: n.assets.map((a) => {
      const isBtc = n.id === "bitcoin" || a.id === "BTC";
      const production = opts.cardInProduction(n.id, a.id);
      return {
        asset: a.id,
        name: a.name,
        stable: a.stable,
        ...(a.contract ? { contract: a.contract } : { native: true }),
        card: {
          production,
          ...(production ? { productionVerified: a.wertProductionVerified === true } : {}),
          sandbox: a.wertSandbox !== null,
          ...(isBtc && !production ? { comingSoon: true } : {}),
          ...(production && a.wertMinUsd ? { minUsd: a.wertMinUsd } : {}),
        },
        cryptoTransfer: true,
      };
    }),
  }));
}
