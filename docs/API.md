# API reference: ASG Pay Fund

Base URL: `https://asgpay-fund.vercel.app` (or your own deployment). Everything below is taken from the code in `apps/fund`. The same information is served live at `/openapi.json`, `/llms.txt` and `/agents.md`.

Funding links need no authentication and no database. A funding link is **stateless**: the destination address, network, coin and amount are encoded in the URL, so anyone can create a link to any address. The payer must verify that the address belongs to the agent they mean to fund. Spend policies (below) are the only stored data.

## Networks and coins

Since API version 0.3.0 a link can target any of these. The default is still **USDC on Base**, so old links and old requests work unchanged. The live list is at `GET /api/assets`.

| Network (`toChain`) | Coins (`toToken`) | Address format |
|---|---|---|
| `Base` (default, `eip155:8453`) | `USDC` (default), `ETH` | `0x` EVM |
| `Bitcoin` (`bip122:000000000019d6689c085ae165831e93`) | `BTC` | Bitcoin mainnet `bc1q…`, `bc1p…`, `1…`, `3…` |
| `Ethereum` (`eip155:1`) | `USDC`, `ETH`, `USDT` | `0x` EVM |
| `Arbitrum` (`eip155:42161`) | `USDC`, `ETH` | `0x` EVM |
| `Polygon` (`eip155:137`) | `USDC`, `POL`, `USDT` | `0x` EVM |
| `Solana` (`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`) | `USDC`, `SOL` | base58 public key |

Production card checkout is **offered only for USDC on Base** (verified end to end); the other pairs below are crypto-transfer only in production until they are verified and listed in `WERT_PRODUCTION_PAIRS`. Wert codes per pair, from [Wert's supported coins and blockchains](https://docs.wert.io/docs/supported-coins-and-blockchains):

| Pair | Wert production | Wert sandbox (test assets only) |
|---|---|---|
| USDC on Base / Ethereum / Arbitrum / Polygon / Solana | `USDC` on `base` / `ethereum` / `arbitrum` / `polygon` / `solana` | `TT` on `base_sepolia` / `sepolia` / `arbitrum_sepolia` / `amoy` / `solana` |
| ETH on Base / Ethereum / Arbitrum | `ETH` on `base` / `ethereum` / `arbitrum` | `ETH` on `base_sepolia` / `sepolia` / `arbitrum_sepolia` |
| USDT on Ethereum / Polygon | `USDT` on `ethereum` / `polygon` | `TT` on `sepolia` / `amoy` |
| POL on Polygon | `POL` on `polygon` | `POL` on `amoy` |
| SOL on Solana | `SOL` on `solana` | `SOL` on `solana` |
| **BTC on Bitcoin** | `BTC` on `bitcoin`, **minimum $30** when card checkout is enabled ([Wert fiat on-ramp docs](https://docs.wert.io/docs/fiat-onramp)). **Not offered yet:** Wert currently rejects this pair (`commodity-network pair is disabled`). Bitcoin links are funded by a direct BTC transfer (QR / BIP-21). Card checkout is coming soon; re-enable with `WERT_BTC_ENABLED=true` after Wert turns the pair on. | **none**: Wert's sandbox has no BTC |

Swaps and bridges are **not** offered by this API. See [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md#dec-1-2026-multichain-and-bitcoin) for what v1 has.

## Validation rules

| Field | Rule |
|---|---|
| `toAddress` | Required, at most 128 characters (longer input is rejected before any decoding). Token contracts, burn addresses and system programs are refused (see [security/payer-safety.md](security/payer-safety.md)). Validated for the network: **EVM**: `0x` + 40 hex; all-lowercase or all-uppercase is normalised to EIP-55, mixed case must match its EIP-55 checksum, the zero address is rejected. **Bitcoin**: mainnet only; bech32 (BIP-173) for SegWit v0 `bc1q…`, bech32m (BIP-350) for Taproot `bc1p…`, Base58Check for `1…` and `3…`. Checksums are verified; testnet (`tb1…`, `m…`, `n…`, `2…`) is rejected; upper-case bech32 is accepted and lower-cased. **Solana**: base58 that decodes to 32 bytes. |
| `toChain` | Optional. One of the networks above (case-insensitive; aliases such as `btc`, `eth`, `mainnet`, `arb`, `matic`, `sol`, chain IDs and CAIP-2 IDs). If omitted, the network is guessed from the address (`0x…` = Base, Bitcoin or Solana formats otherwise). `GET` also accepts `network`. `Stellar` returns `400` (Stellar wallets are funded on fund.asgcard.dev). |
| `toToken` | Optional. A coin offered on that network (case-insensitive). Default `USDC`, or the network's coin if it has no USDC (BTC on Bitcoin). `ANY` (or `*`) leaves the coin to the payer: the page shows a coin switcher. A coin that the network does not offer (e.g. `BTC` on Base) returns `400`. |
| `toAmount` | Optional (USD). At most 2 decimals (up to 7 integer digits). Bounds default to **$10 to $2000** (`FUND_MIN_USD` / `FUND_MAX_USD`). If omitted, the payer chooses the amount. When `WERT_BTC_ENABLED=true`, BTC also has Wert's **$30** card minimum. |
| `agentName` | Optional. Control characters and `<` `>` are stripped, trimmed, max 64 characters. Defaults to `AI Agent`. **Not verified:** the page shows it as unverified. Refused (`400`) if it mentions ASG Pay / ASG / Wert / Vercel (look-alikes included) or contains a URL or domain. |
| `memo` | Optional. Same sanitising and rules, max 140 characters. Shown to the payer as an unverified note. |
| `mode` | Optional. `sandbox` makes the link use the Wert sandbox (test assets, see above) and disables crypto transfers on the page. Any other value is ignored. |

## `POST /api/links` (also `GET /api/links`)

Creates a funding link.

```bash
# Bitcoin
curl -s -X POST https://asgpay-fund.vercel.app/api/links \
  -H 'content-type: application/json' \
  -d '{"agentName":"Research Agent","toAddress":"bc1q…","toAmount":50,"toToken":"BTC","toChain":"Bitcoin"}'

# USDC on Base (the default, same as before)
curl -s -X POST https://asgpay-fund.vercel.app/api/links \
  -H 'content-type: application/json' \
  -d '{"agentName":"Research Agent","toAddress":"0xYourBaseWallet","toAmount":25,"memo":"GPU credits"}'
```

`GET` takes the same fields as query parameters:
`/api/links?agentName=Research+Agent&toAddress=…&toChain=Solana&toToken=SOL&toAmount=25`

Response `200`:

```json
{
  "url": "https://asgpay-fund.vercel.app/?agentName=Research+Agent&toAddress=bc1q…&toAmount=50&toToken=BTC&toChain=Bitcoin",
  "qrSvgUrl": "https://asgpay-fund.vercel.app/api/links/qr?…",
  "agentName": "Research Agent",
  "toAddress": "bc1q… (normalised)",
  "toAmount": 50,
  "toToken": "BTC",
  "toChain": "Bitcoin",
  "network": "bitcoin",
  "caip2": "bip122:000000000019d6689c085ae165831e93",
  "assetChoice": "fixed | payer",
  "availableAssets": ["BTC"],
  "cardAvailable": true,
  "memo": null,
  "mode": "production | sandbox",
  "expiresNote": "Links do not expire: they are stateless (no database). …",
  "verifyNote": "Stateless link: … the payer must verify the address …"
}
```

`toChain` is the network's display name and `network` its ID. `cardAvailable` says whether Wert card checkout is offered for this pair in the link's mode. In production it is true only for verified pairs (today **USDC on Base**) and pairs listed in `WERT_PRODUCTION_PAIRS`; BTC needs `WERT_BTC_ENABLED=true`. In sandbox it is true wherever Wert has a test asset (never for BTC). With `toToken: "ANY"` the response has `assetChoice: "payer"`, `toToken: null` and the URL has no `toToken`.

On the page, crypto payments show the address, a QR code and a payment URI: EIP-681 for EVM (ERC-20 `transfer` for tokens, `value` in wei for native coins), BIP-21 for Bitcoin, Solana Pay for Solana. The amount is pre-filled only for stablecoins (USDC, USDT); for volatile coins (BTC, ETH, POL, SOL) the page says "send about $X worth" because there is no price oracle.

| Status | Meaning |
|---|---|
| `400` | Validation error. Body: `{ "error": "…" }`. Also returned for an invalid JSON body or a body that is not an object. |
| `413` | Request body larger than 4096 bytes (checked through `Content-Length`). |
| `429` | Rate limited, with a `Retry-After` header. |

CORS is open (`Access-Control-Allow-Origin: *`) so browser-based agents can call it. `OPTIONS` returns `204`. Responses are `Cache-Control: no-store`.

## `GET /api/assets`

The supported networks and coins as JSON: `defaultNetwork`, `defaultAsset`, `amountUsd` (bounds), `cardEnvironment`, and per network its `caip2`, address format and coins (contract or mint, `card.production` / `card.sandbox`: whether card checkout is actually offered, `card.productionVerified`, Wert minimum). `card.production` is true only for USDC on Base unless more pairs are enabled with `WERT_PRODUCTION_PAIRS`.

## `GET /api/links/qr`

Same query parameters as `GET /api/links`. Returns the funding link as an `image/svg+xml` QR code (cached for a day). Errors come back as JSON with `400`.

## `POST /api/wert/session`

Used by the page when someone clicks "Pay with card". It creates a single-use Wert checkout session on the server and returns what the browser needs to open the widget. It is **not** meant for agents.

- Same-origin only: the `Origin` header is **required** and must match the site (HTTPS on Vercel). A missing `Origin`, `Origin: null`, a cross-site `Origin` or `Sec-Fetch-Site` other than `same-origin` is rejected with `403`.
- Body (max 2048 bytes): `toAddress` (validated for the network, as above), `toAmount` (required, validated against the limits for that coin), optional `toChain` and `toToken` (same defaults as links), optional `mode: "sandbox"`.
- Response `200`: `sessionId`, `requestId`, `partnerId`, `origin`, `env`, `commodity`, `network`.
- Errors: `400` validation, a pair with no card checkout in that mode, or BTC while card checkout is still coming soon; `403` cross-origin, `413`, `429`, `502` when Wert is unreachable or rejects the request (with a generic message; details are logged on the server only), `503` when card payments are not configured on the deployment.
- `GET` returns `405`.

Wert environments:

| | `production` | `sandbox` |
|---|---|---|
| Asset | the pair's production code (default `USDC` on `base`) | the pair's sandbox test asset (default `TT` on `base_sepolia`); none for BTC |
| Widget origin | `https://widget.wert.io` | `https://sandbox.wert.io` |
| Credentials | `WERT_PARTNER_ID`, `WERT_API_KEY`, only on a production deployment | `WERT_SANDBOX_PARTNER_ID`, `WERT_SANDBOX_API_KEY` only (never the production key) |

## `GET /api/health`

Returns `{ ok, wertEnv, cardConfigured, asset, limits }`. It does not return credentials. `?mode=sandbox` reports the sandbox configuration.

## Discovery endpoints

| Path | Content |
|---|---|
| `/openapi.json` | OpenAPI 3.1 description of `/api/links`, `/api/links/qr`, `/api/assets` and `/api/policies` |
| `/llms.txt` | Plain-text agent guide (same body as `/agents.md`) |
| `/agents.md` | Markdown agent guide |

## Spend policies: `/api/policies`

An owner sets limits for an agent once; the agent asks before each payment. Limits are checked by the real `PolicyEngine` from `@asgcard/pay` 0.3.0 (fail-closed: if it cannot load, every payment is denied), plus ASG Pay Fund gates for networks, coins, blocked recipients and owner approval.

> **How it is enforced.** ASG Pay Fund does not move money itself. The policy is enforced when the paying agent (or its ASG Pay wallet) calls `/check` before each payment and only pays on `decision: "allow"`. `record: true` adds the payment to the spend ledger. Funding links (money coming in) are never limited by spend policies. The agent demo in `apps/agent-demo` still uses its own in-session `PolicyEngine` and does not call this API yet.

Storage: a private Vercel Blob store (one JSON object per policy, with ETag checks so concurrent writes do not overwrite each other). The production store (`BLOB_READ_WRITE_TOKEN`) is used **only when `VERCEL_ENV=production`**; previews and local dev use a separate store (`PREVIEW_BLOB_READ_WRITE_TOKEN`) or memory, never the production store. In memory, policies are lost on restart; the API reports `storage: "memory"` and the page shows a warning. See [security/environments.md](security/environments.md).

### Policy fields

| Field | Type | Notes |
|---|---|---|
| `agentName` | string, max 64 | required |
| `wallets` | `[{ network, address }]`, max 10 | optional, addresses validated for the network |
| `maxPerTransactionUsd` | number > 0 | required |
| `dailyLimitUsd`, `weeklyLimitUsd`, `monthlyLimitUsd` | number or null | rolling 24 hours, 7 days, 30 days |
| `allowedNetworks` | network IDs | empty = any |
| `allowedAssets` | coin symbols | empty = any |
| `allowedRecipients` | addresses or merchant domains, max 100 | empty = any; if set, a payment without a recipient is denied |
| `blockedRecipients` | addresses or merchant domains, max 100 | always denied |
| `requireApprovalAboveUsd` | number or null | above this, the decision is `require_approval` |

Recipients are compared case-insensitively and must match exactly (a domain entry does not match its subdomains). EVM and Bitcoin addresses are validated when the policy is saved.

### Endpoints

| Method and path | Auth | What it does |
|---|---|---|
| `POST /api/policies` | none | Creates a policy. `201` with `policyId`, `policy`, `ownerToken`, `agentToken`, `storage`. **The tokens are shown only once**; only their SHA-256 hashes are stored. |
| `GET /api/policies/{id}` | none | The policy (no token hashes) and the amounts spent in the last 24 hours, 7 days and 30 days. `404` if unknown. |
| `PUT` or `PATCH /api/policies/{id}` | `Authorization: Bearer <ownerToken>` | Updates the fields sent. `401` without a valid owner token, `409` on a concurrent change. |
| `DELETE /api/policies/{id}` | owner token | Deletes the policy. |
| `POST /api/policies/{id}/check` | none for a dry run; agent or owner token when `record: true` | Body `{ amountUsd, recipient?, network?, asset?, record? }`. Returns `decision` (`allow`, `deny` or `require_approval`), every gate with pass/fail and reason, `remainingUsd` (per transaction, day, week, month) and `recorded`. `amountUsd` must be at least `0.01`; amounts are counted in whole cents (rounded up). With `record: true` an allowed payment is added to the ledger: totals are kept per hour for 31 days and are never truncated, so the daily/weekly/monthly limits always see every recorded spend (a spend can count for up to one hour longer than its window). `spent.recent` shows the last 10 spends. |

```bash
curl -s -X POST https://asgpay-fund.vercel.app/api/policies/<policyId>/check \
  -H 'content-type: application/json' -H 'authorization: Bearer <agentToken>' \
  -d '{"amountUsd":5,"recipient":"api.example.com","network":"base","asset":"USDC","record":true}'
```

If the check itself fails on the server, it returns `500` with `decision: "deny"`. Token comparison is constant-time. The `/policy` page is a UI for the same API: create or open a policy, tokens with copy buttons, and a "Test a payment" panel that never records.

## MCP server: `/api/mcp`

Streamable HTTP MCP server (built with `mcp-handler`), server name `asgpay-fund`, version `0.3.0`. Client config for Cursor, Claude and similar:

```json
{ "mcpServers": { "asgpay-fund": { "url": "https://asgpay-fund.vercel.app/api/mcp" } } }
```

| Tool | Arguments | Notes |
|---|---|---|
| `create_funding_link` | `agentName`, `toAddress`, `network?` (`Base`, `Bitcoin`, `Ethereum`, `Arbitrum`, `Polygon`, `Solana`), `asset?` (`USDC`, `ETH`, `USDT`, `POL`, `SOL`, `BTC`, `ANY`), `toAmount?`, `memo?`, `sandbox?` | Same rules and response as `POST /api/links`. Defaults to USDC on Base. `sandbox: true` makes a test link. |
| `list_supported_assets` | none | Same as `GET /api/assets`. |
| `create_spend_policy` | the policy fields | Returns `policyId`, `ownerToken`, `agentToken` once. |
| `get_spend_policy` | `policyId` | Policy and amounts spent. |
| `update_spend_policy` | `policyId`, `ownerToken`, fields to change | |
| `check_payment` | `policyId`, `amountUsd`, `recipient?`, `network?`, `asset?`, `record?`, `agentToken?` | Pay only on `allow`. |

On success a tool returns a text block plus `structuredContent`. On a validation error it returns `isError: true` with the message; unexpected server errors return a generic `Internal error`.

**Request limits:** a POST body may be at most **16 KB** (counted while streaming, whatever `Content-Length` says), and **JSON-RPC batches are not accepted** (send one call per HTTP request); both return a JSON-RPC error (`413` / `400`). Every string argument has a maximum length: addresses 128, `recipient` and recipient list entries 120, `policyId` 64, `ownerToken`/`agentToken` 128, `agentName` 64, `memo` 140.

## Rate limits

Request bodies are capped while streaming (chunked bodies included): `/api/links` 4 KB, `/api/policies` 8 KB, `/api/policies/{id}/check` 4 KB, `/api/wert/session` 2 KB, `/api/mcp` 16 KB; larger bodies get `413`. Over-long policy fields (`agentName` 64, recipients 120, wallet addresses 128) and check fields (`recipient` 120, `memo` 140) get `400`.

Best-effort, per serverless instance, per client IP: 30 requests per minute for `/api/links` and `/api/mcp` (`LINKS_RATE_LIMIT_PER_MIN`); for policies, 10 per minute to create, 20 to update or delete, 60 to read or check, 60 per minute for `/api/links/qr`, 10 per minute for `/api/wert/session` (`RATE_LIMIT_PER_MIN`). They are not a hard limit across instances; the cross-instance limits are Vercel Firewall rules, listed in [security/rate-limits.md](security/rate-limits.md) (applied in the Vercel dashboard or CLI, not from code).
