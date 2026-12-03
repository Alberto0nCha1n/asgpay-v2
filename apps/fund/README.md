# asgpay-fund: ASG Pay multichain funding links and spend policies

Drop-in compatible with fund.asgcard.dev links:

    /?agentName=My+Agent&toAddress=0x…&toAmount=50&toToken=USDC&toChain=Base
    /?agentName=My+Agent&toAddress=bc1q…&toAmount=50&toToken=BTC&toChain=Bitcoin

- `toChain` / `network`: `Base` (default), `Bitcoin`, `Ethereum`, `Arbitrum`, `Polygon`, `Solana`. If omitted it is guessed from the address. Stellar `G…` addresses are handed off to fund.asgcard.dev.
- `toToken`: a coin offered on that network (`USDC` default; `BTC`, `ETH`, `USDT`, `POL`, `SOL`), or omit it on a page link to let the payer choose. `GET /api/assets` lists the pairs.
- `toAddress`: validated per network (EIP-55; Bitcoin mainnet bech32/bech32m/Base58Check; Solana base58).
- `mode=sandbox`: forces the Wert sandbox (test assets; no BTC) and disables crypto transfers. Use for demo/test wallets.
- `toAmount`: USD, bounded by `FUND_MIN_USD`/`FUND_MAX_USD` (defaults 10–2000). When `WERT_BTC_ENABLED=true`, BTC also has Wert's $30 card minimum.

Pay with card (production: USDC on Base only, plus pairs listed in `WERT_PRODUCTION_PAIRS` after they are verified): `POST /api/wert/session` creates a single-use Wert session server-side (`flow_type: simple_full_restrict`, the pair's Wert commodity and network) and the client opens `@wert-io/widget-initializer`. **Bitcoin:** funded by a direct BTC transfer (QR / BIP-21) for now; card checkout is coming soon (re-enable with `WERT_BTC_ENABLED=true` after Wert turns the pair on).
Pay with crypto: address, QR and a payment URI (EIP-681, BIP-21 or Solana Pay).

Spend policies: `/policy` page, `/api/policies` REST routes and MCP tools. Checks use the `@asgcard/pay` `PolicyEngine` (fail-closed). Enforced when the agent calls `/api/policies/{id}/check` before paying.

Full reference: [../../docs/API.md](../../docs/API.md).

## Env (server only, set as Vercel encrypted/sensitive vars)

| Var | |
|---|---|
| `WERT_ENV` | `production` or `sandbox` (default sandbox: test assets) |
| `WERT_PARTNER_ID` | Wert partner ID for that environment |
| `WERT_API_KEY` | Wert partner API key for that environment (never client-side) |
| `WERT_SANDBOX_PARTNER_ID` / `WERT_SANDBOX_API_KEY` | sandbox creds used by `&mode=sandbox` links (never falls back to production creds) |
| `FUND_MIN_USD` / `FUND_MAX_USD` | amount bounds |
| `RATE_LIMIT_PER_MIN` | session creations per IP per minute (default 10, per instance) |
| `BLOB_READ_WRITE_TOKEN` | optional, **Production only**: the production private Blob store for spend policies (set when a Blob store is connected). Read only when `VERCEL_ENV=production`. Without it, policies are kept in memory only. |
| `PREVIEW_BLOB_READ_WRITE_TOKEN` | optional, Preview/Development: a **separate** Blob store for spend policies on previews and local dev. Refused if it points at the production store. Without it, non-production deployments keep policies in memory. |

Rotating the Wert key = update `WERT_API_KEY` and redeploy.
