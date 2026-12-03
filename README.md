# ASG Pay v2

**ASG Pay is the banking layer for autonomous agents**: a financial suite that gives AI agents wallets, virtual cards, spending policies and payments, built by [ASG Compute](https://asgcompute.com). ASG Pay v2 settles on **Base** and adds a way to fund an agent's wallet with a card or with crypto, in **Bitcoin** or in USDC, ETH, USDT, POL or SOL on Base, Ethereum, Arbitrum, Polygon or Solana, plus spend policies for agents.

This monorepo holds the two apps built for the ASG Pay v2 demo at **AWS re:Invent 2026** in Las Vegas, with Vercel's [eve](https://vercel.com) agent framework.

| App | What it is | Live |
|---|---|---|
| [`apps/fund`](apps/fund) | **ASG Pay Fund**: shareable funding links for an agent wallet on Base, Bitcoin, Ethereum, Arbitrum, Polygon or Solana. Send crypto, or pay by card (Wert on-ramp) for USDC on Base; Bitcoin is a direct BTC transfer for now (card coming soon). Agent spend policies. REST API, MCP server and agent docs included. | https://asgpay-fund.vercel.app |
| [`apps/agent-demo`](apps/agent-demo) | **ASG Pay agent demo**: an eve agent with a wallet, a virtual card, a spending policy and x402 (HTTP 402) payments. Sandbox only, scripted model. | https://asgpay-v2-demo.vercel.app |

More: [pay.asgcard.dev](https://pay.asgcard.dev) · [`@asgcard/pay`](https://www.npmjs.com/package/@asgcard/pay) · [fund.asgcard.dev](https://fund.asgcard.dev) (Stellar links)

![ASG Pay Fund](docs/images/fund-home.png)

## Architecture

```mermaid
flowchart LR
  Agent["AI agent"] -- "MCP / REST" --> Fund["apps/fund<br/>funding links"]
  Demo["apps/agent-demo<br/>eve agent + ASG Pay tools"] -- "POST /api/links (sandbox)" --> Fund
  Demo -- "HTTP 402 paid API" --> Paid["x402-style demo API"]
  Payer["Human or agent payer"] --> Fund
  Fund -- "card" --> Wert["Wert on-ramp"]
  Fund -- "crypto transfer" --> Chains["Base, Bitcoin, Ethereum,<br/>Arbitrum, Polygon, Solana"]
  Wert --> Chains
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the details.

## Quick start

Requirements: Node.js 24 and npm.

### Funding app (`apps/fund`)

```bash
cd apps/fund
cp .env.example .env.local     # card payments need Wert credentials; links and the API work without them
npm ci
npm run dev                    # http://localhost:3000
npm run build                  # production build
```

Try it: `http://localhost:3000/?agentName=My+Agent&toAddress=0xf8f85139Ada0c53708cCf8b305989542f308072D&toAmount=25&toToken=USDC&toChain=Base`

Without Wert credentials the page still renders and the API still works; the card button reports that card payments are not configured. With `mode=sandbox` links and sandbox credentials you get Wert's test checkout.

### Agent demo (`apps/agent-demo`)

```bash
cd apps/agent-demo
cp .env.example .env.local
npm ci
npm run mock402                # terminal 1: local x402-style paid API on :4021 (optional)
npm run demo:web               # terminal 2: web chat at http://localhost:3000 with the scripted model, no API key needed
# with a real model instead:
# AI_GATEWAY_API_KEY=... npm run dev:web -- -p 3000
npm run build                  # eve build
```

Try the prompts listed on the page, for example: *"Give my agent a $20 card with a $5 per-transaction limit, then pay this 402 API …/api/paid/premium-data"*.

## API and MCP in short

Full reference: [docs/API.md](docs/API.md).

- **MCP** (streamable HTTP): `https://asgpay-fund.vercel.app/api/mcp`, tools `create_funding_link({ agentName, toAddress, network?, asset?, toAmount?, memo?, sandbox? })`, `list_supported_assets`, `create_spend_policy`, `get_spend_policy`, `update_spend_policy`, `check_payment`.
- **REST**: `POST /api/links` with `{ agentName, toAddress, toChain?, toToken?, toAmount?, memo?, mode? }` returns `{ url, qrSvgUrl, … }`. Default USDC on Base. `GET /api/assets` lists networks and coins. `/api/policies` creates, reads, updates and checks spend policies.
- **Rules**: addresses are validated per network (EIP-55, Bitcoin mainnet bech32/bech32m/Base58Check, Solana base58), $10 to $2000, `mode=sandbox` for test links. Bitcoin is funded by a direct BTC transfer (card checkout coming soon). Swaps and bridges are not offered.
- **Agent docs**: `/openapi.json`, `/llms.txt`, `/agents.md`.

```bash
curl -s -X POST https://asgpay-fund.vercel.app/api/links \
  -H 'content-type: application/json' \
  -d '{"agentName":"Research Agent","toAddress":"0xYourBaseWallet","toAmount":25,"mode":"sandbox"}'
```

## Security notes

- **No secrets in this repo.** Configuration is read from environment variables; only `.env.example` files with empty placeholders are committed. The Wert partner ID is public but is still kept in an environment variable.
- **Sandbox vs production.** The demo is sandbox only: its wallet is an ephemeral test wallet and its funding links always use `mode=sandbox` (Wert's test token on Base Sepolia). Production funding uses USDC on Base and real card charges. A sandbox link never uses production credentials.
- **Stateless links.** Anyone can create a link to any address, so a payer must verify that the address belongs to the agent they mean to fund. The UI and the API both say so. Token contracts and burn addresses are refused, and `agentName` / `memo` are shown as unverified and may not use ASG Pay or partner names (see [docs/security/payer-safety.md](docs/security/payer-safety.md)).
- **Security headers.** Both apps send a per-request nonce CSP (`frame-ancestors 'none'`, only the Wert widget may be framed), `nosniff`, `Referrer-Policy` and HSTS. See [docs/SECURITY.md](docs/SECURITY.md).
- **Never send real funds to a demo or sandbox wallet.**
- **Spend policies** are enforced only when the paying agent or wallet calls the check endpoint; ASG Pay Fund does not move money itself. Policy tokens are shown once and stored hashed.
- Rate limits in the code are best effort, per serverless instance.

## Documentation

- [docs/DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md): dated timeline, decisions, problems and fixes, next steps
- [docs/API.md](docs/API.md): REST endpoints, validation, MCP tool schema
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the apps are put together
- [docs/upstream](docs/upstream): notes and a proposed patch for adding Base to `fund.asgcard.dev`

## Credits

Built by **ASG Compute** — Alberto Guerrero (Co-founder and CBO) and Aidar Sabirov (Co-founder and CEO) — at AWS re:Invent 2026 in Las Vegas, with Vercel's eve agent framework.

ASG Compute is also building GPU compute in LATAM and is looking for offtakers and investors interested in compute power opportunities in the region.

## License

No license has been chosen yet. Until one is added, all rights are reserved.
