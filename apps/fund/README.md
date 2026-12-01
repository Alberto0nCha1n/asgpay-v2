# asgpay-fund — ASG Pay funding links for Base

Drop-in compatible with fund.asgcard.dev links:

    /?agentName=My+Agent&toAddress=0x…&toAmount=50&toToken=USDC&toChain=Base

- `toAddress`: Base 0x address, EIP-55 checksum or all-lowercase. Stellar `G…` addresses are handed off to fund.asgcard.dev.
- `toChain` / `network`: `Base` (default). `toToken`: `USDC`.
- `mode=sandbox`: forces the Wert sandbox (Test Token on Base Sepolia) and disables crypto transfers. Use for demo/test wallets.
- `toAmount`: USD, bounded by `FUND_MIN_USD`/`FUND_MAX_USD` (defaults 10–2000).

Pay with card: `POST /api/wert/session` creates a single-use Wert session server-side (`flow_type: simple_full_restrict`, USDC on `base`) and the client opens `@wert-io/widget-initializer`.
Pay with crypto: address, QR and an EIP-681 USDC transfer link (chain 8453, Circle USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`).

## Env (server only, set as Vercel encrypted/sensitive vars)

| Var | |
|---|---|
| `WERT_ENV` | `production` or `sandbox` (default sandbox: Test Token on base_sepolia) |
| `WERT_PARTNER_ID` | Wert partner ID for that environment |
| `WERT_API_KEY` | Wert partner API key for that environment (never client-side) |
| `WERT_SANDBOX_PARTNER_ID` / `WERT_SANDBOX_API_KEY` | sandbox creds used by `&mode=sandbox` links (never falls back to production creds) |
| `FUND_MIN_USD` / `FUND_MAX_USD` | amount bounds |
| `RATE_LIMIT_PER_MIN` | session creations per IP per minute (default 10, per instance) |

Rotating the Wert key = update `WERT_API_KEY` and redeploy.
