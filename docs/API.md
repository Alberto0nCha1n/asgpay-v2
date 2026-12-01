# API reference: ASG Pay Fund

Base URL: `https://asgpay-fund.vercel.app` (or your own deployment). Everything below is taken from the code in `apps/fund`. The same information is served live at `/openapi.json`, `/llms.txt` and `/agents.md`.

There is no authentication and no database. A funding link is **stateless**: the destination address and amount are encoded in the URL, so anyone can create a link to any address. The payer must verify that the address belongs to the agent they mean to fund.

## Validation rules

| Field | Rule |
|---|---|
| `toAddress` | Required. A Base address: `0x` followed by 40 hex characters. All-lowercase or all-uppercase is accepted and normalised to the EIP-55 checksum form. A mixed-case address must match its EIP-55 checksum, otherwise the request is rejected. The zero address is rejected. |
| `toAmount` | Optional (USD). Must match a number with at most 2 decimals (up to 7 integer digits). Bounds default to **$10 to $2000** (`FUND_MIN_USD` / `FUND_MAX_USD`). If omitted, the payer chooses the amount. |
| `toToken` | `USDC` only (case-insensitive). Default `USDC`. |
| `toChain` | `Base` only. Accepted aliases: `base`, `base-mainnet`, `base_mainnet`, `8453`, `eip155:8453`. `GET` also accepts `network` as an alias. Anything else, including `Stellar`, returns `400 Only toChain=Base is supported.` |
| `agentName` | Optional. Control characters and `<` `>` are stripped, trimmed, max 64 characters. Defaults to `AI Agent`. |
| `memo` | Optional. Same sanitising, max 140 characters. |
| `mode` | Optional. `sandbox` makes the link use the Wert sandbox (Test Token on Base Sepolia) and disables crypto transfers on the page. Any other value is ignored. |

## `POST /api/links` (also `GET /api/links`)

Creates a funding link.

```bash
curl -s -X POST https://asgpay-fund.vercel.app/api/links \
  -H 'content-type: application/json' \
  -d '{"agentName":"Research Agent","toAddress":"0xYourBaseWallet","toAmount":25,"toToken":"USDC","toChain":"Base","memo":"GPU credits"}'
```

`GET` takes the same fields as query parameters:
`/api/links?agentName=Research+Agent&toAddress=0x…&toAmount=25`

Response `200`:

```json
{
  "url": "https://asgpay-fund.vercel.app/?agentName=Research+Agent&toAddress=0x…&toAmount=25&toToken=USDC&toChain=Base",
  "qrSvgUrl": "https://asgpay-fund.vercel.app/api/links/qr?…",
  "agentName": "Research Agent",
  "toAddress": "0x… (EIP-55 checksum)",
  "toAmount": 25,
  "toToken": "USDC",
  "toChain": "Base",
  "memo": "GPU credits",
  "mode": "production | sandbox",
  "expiresNote": "Links do not expire: they are stateless (no database). …",
  "verifyNote": "Stateless link: … the payer must verify the address …"
}
```

`mode` in the response reports which Wert environment the link will use. Share `url` with the payer. The `qrSvgUrl` is an SVG QR code of the same link.

| Status | Meaning |
|---|---|
| `400` | Validation error. Body: `{ "error": "…" }`. Also returned for an invalid JSON body or a body that is not an object. |
| `413` | Request body larger than 4096 bytes (checked through `Content-Length`). |
| `429` | Rate limited, with a `Retry-After` header. |

CORS is open (`Access-Control-Allow-Origin: *`) so browser-based agents can call it. `OPTIONS` returns `204`. Responses are `Cache-Control: no-store`.

## `GET /api/links/qr`

Same query parameters as `GET /api/links`. Returns the funding link as an `image/svg+xml` QR code (cached for a day). Errors come back as JSON with `400`.

## `POST /api/wert/session`

Used by the page when someone clicks "Pay with card". It creates a single-use Wert checkout session on the server and returns what the browser needs to open the widget. It is **not** meant for agents.

- Same-origin only: a request with a cross-site `Origin` header is rejected with `403`.
- Body (max 2048 bytes): `toAddress` (validated as above), `toAmount` (required, validated against the limits), optional `toToken` (must be `USDC`), optional `mode: "sandbox"`.
- Response `200`: `sessionId`, `requestId`, `partnerId`, `origin`, `env`, `commodity`, `network`.
- Errors: `400` validation, `403` cross-origin, `413`, `429`, `502` when Wert is unreachable or rejects the request, `503` when card payments are not configured on the deployment.
- `GET` returns `405`.

Wert environments:

| | `production` | `sandbox` |
|---|---|---|
| Asset | `USDC` on `base` | `TT` (Wert Test Token) on `base_sepolia` |
| Widget origin | `https://widget.wert.io` | `https://sandbox.wert.io` |

## `GET /api/health`

Returns `{ ok, wertEnv, cardConfigured, asset, limits }`. It does not return credentials. `?mode=sandbox` reports the sandbox configuration.

## Discovery endpoints

| Path | Content |
|---|---|
| `/openapi.json` | OpenAPI 3.1 description of `/api/links` and `/api/links/qr` |
| `/llms.txt` | Plain-text agent guide (same body as `/agents.md`) |
| `/agents.md` | Markdown agent guide |

## MCP server: `/api/mcp`

Streamable HTTP MCP server (built with `mcp-handler`), server name `asgpay-fund`, version `0.2.0`. Client config for Cursor, Claude and similar:

```json
{ "mcpServers": { "asgpay-fund": { "url": "https://asgpay-fund.vercel.app/api/mcp" } } }
```

One tool: **`create_funding_link`**

| Argument | Type | Required | Notes |
|---|---|---|---|
| `agentName` | string, max 64 | yes | Display name of the agent being funded |
| `toAddress` | string | yes | Base wallet, EIP-55 checksum or lowercase |
| `toAmount` | number, positive | no | USD, default bounds 10 to 2000. Omit to let the payer choose |
| `memo` | string, max 140 | no | Note shown to the payer |

The tool always uses `USDC` on `Base`. It has no `mode` argument, so it cannot create sandbox links; use `POST /api/links` with `"mode":"sandbox"` for those.

On success it returns a text block (`Funding link: …`, `QR: …`, and the verify note) plus `structuredContent` with the same fields as the REST response (without `ok`). On a validation error it returns `isError: true` with the message.

## Rate limits

Best-effort, per serverless instance, per client IP: 30 requests per minute for `/api/links` and `/api/mcp` (`LINKS_RATE_LIMIT_PER_MIN`), 60 per minute for `/api/links/qr`, 10 per minute for `/api/wert/session` (`RATE_LIMIT_PER_MIN`). They are not a hard limit across instances; see "Next steps" in [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md) for the planned Vercel Firewall rule.
