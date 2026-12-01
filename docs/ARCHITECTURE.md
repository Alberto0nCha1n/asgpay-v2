# Architecture

The repo has two independent Next.js apps. They are deployed as two Vercel projects and talk to each other only over public HTTP.

```mermaid
flowchart LR
  subgraph Demo["apps/agent-demo (asgpay-v2-demo.vercel.app)"]
    UI["Web chat UI (Next.js)"] --> EVE["eve agent + 5 tools"]
    EVE --> PE["@asgcard/pay PolicyEngine"]
    EVE --> PAID["/api/paid/[resource]<br/>x402-style demo API"]
  end
  subgraph Fund["apps/fund (asgpay-fund.vercel.app)"]
    API["REST /api/links, /api/links/qr"]
    MCP["MCP /api/mcp"]
    PAGE["Funding page"]
    SESS["/api/wert/session"]
  end
  EVE -- "POST /api/links (mode=sandbox)" --> API
  Agent["Any other agent"] --> MCP
  Agent --> API
  Payer["Human or agent payer"] --> PAGE
  PAGE -- "card" --> SESS --> Wert["Wert on-ramp"]
  PAGE -- "USDC transfer (EIP-681 / QR)" --> Base["Base network"]
  Wert --> Base
  PAGE -. "Stellar addresses" .-> Stellar["fund.asgcard.dev"]
```

## apps/fund: funding links for Base

A Next.js 16 app (App Router, `react` 19) with no database. All state lives in the URL.

| Path | Role |
|---|---|
| `app/page.tsx` | Landing page, plus the funding page when `?toAddress=…` is present. Validates the link, renders the "Pay with card" and "Pay with crypto" sections. Stellar links are handed off to `fund.asgcard.dev`. |
| `app/_components/card-pay.tsx` | Client component: asks the server for a Wert session on each click (sessions are single-use and expire in 30 seconds), then opens the Wert widget with `@wert-io/widget-initializer`. Refuses to open a non-sandbox checkout on a sandbox link. |
| `app/_components/create-link.tsx`, `connect-agent.tsx` | The "Create a funding link" form and the "Connect your agent" panel (MCP, REST, JS and Prompt tabs). |
| `app/api/links`, `app/api/links/qr` | REST API and QR code. |
| `app/api/mcp` | MCP server with the `create_funding_link` tool. |
| `app/api/wert/session` | Server-side creation of a Wert session. The partner API key is only read here. |
| `app/openapi.json`, `app/llms.txt`, `app/agents.md` | Machine-readable docs, generated from `lib/docs.ts` with the live limits. |
| `lib/chains.ts` | Shared validation (EIP-55 checksum with `@noble/hashes`, amount bounds, EIP-681 URI for USDC on Base). No secrets. |
| `lib/config.ts` | Wert environment selection and credentials (server only). |
| `lib/links.ts` | Builds funding links, shared by REST, MCP and the QR route. |
| `lib/rate-limit.ts` | Best-effort sliding-window limiter per instance. |
| `next.config.ts` | Security headers (HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies). |

### Card payments (Wert)

1. The browser calls `POST /api/wert/session` with the address, amount and optionally `mode`.
2. The server validates the input, picks the Wert environment, and creates a session at Wert's partner API with `flow_type: "simple_full_restrict"`, `currency: "USD"`, the commodity and network for that environment, and the destination address.
3. The browser opens the Wert widget with the partner ID and session ID. The widget collects the phone number, KYC and card; Wert delivers USDC on Base to the destination address.

Production uses `USDC` on `base`. The Wert sandbox has no USDC on Base, so sandbox uses its Test Token `TT` on `base_sepolia`.

### Sandbox isolation

A link with `mode=sandbox` always uses the sandbox, even on a production deployment, and the sandbox uses its own credentials (`WERT_SANDBOX_*`). On a production deployment it never falls back to the production key. Crypto transfers are disabled on sandbox links, because the destination is a test wallet.

### Crypto payments

The page shows the address, a QR code and an EIP-681 transfer URI for Circle's native USDC on Base (chain 8453, contract `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`).

## apps/agent-demo: an eve agent with ASG Pay tools

Built on Vercel's eve framework. The agent is a directory of files under `agent/`; the web UI in `apps/web` is a Next.js app wired to it with `withEve`.

| Path | Role |
|---|---|
| `agent/agent.ts` | Model selection. With a real model key (AI Gateway or OpenAI) the real model runs; with `ASGPAY_SCRIPTED_MODEL=1` a deterministic scripted model calls the same tools, which is what the public demo uses. |
| `agent/instructions.md` | The agent's identity and rules (Base only, never claim real money moved, never reveal keys). |
| `agent/tools/issue_virtual_card.ts` | Simulated virtual card. |
| `agent/tools/set_spending_policy.ts` | Per-transaction cap, budget, chain allowlist, enforced by the real `PolicyEngine` from `@asgcard/pay`. |
| `agent/tools/pay_402.ts` | Calls an API; on HTTP 402 reads the x402-style challenge, checks the policy and the Base-only allowlist, settles (simulated) and retries with an `X-PAYMENT` header. |
| `agent/tools/create_funding_link.ts` | Creates a funding link through the public `/api/links` of the fund app (always `mode=sandbox` for the demo wallet) and a Wert sandbox link. |
| `agent/tools/check_balance.ts` | Card balance, spend, remaining budget, payment history. |
| `agent/lib/asgpay.ts` | Per-session demo state (`defineState`), wallet creation and the `PolicyEngine`. Loads the CommonJS files of `@asgcard/pay` by path (see the development log). |
| `agent/channels/eve.ts` | Public web chat channel. Every chat is its own anonymous demo user. |
| `apps/web/app/api/paid/[resource]` | The paywalled demo API (`premium-data` $0.50, `gpu-quote` $2, `expensive` $9, `solana-data` $1 on a non-Base network). |
| `apps/web/app/fund/*` | A Wert widget page used by the sandbox link. |
| `scripts/mock-402.mjs`, `scripts/demo-chat.mjs` | Local mock paywall and terminal chat client. |

### What is real and what is simulated

| Piece | Status |
|---|---|
| eve agent, five typed tools, web chat | Real |
| Spending policy | Real `PolicyEngine` from `@asgcard/pay` (fail-closed) |
| HTTP 402 flow | Real HTTP: the tool calls the API, parses the challenge, checks policy, retries with a proof header |
| Agent wallet address | Real Base Sepolia address (ephemeral, in memory) |
| Funding link | Real call to the fund app's public API, forced to sandbox |
| Card issuing and on-chain settlement | **Simulated.** Every tool result is labelled DEMO. |
| Model | **Scripted**, not an LLM, because no AI Gateway key was available |

The demo never moves real money, and the demo wallet must never receive any.
