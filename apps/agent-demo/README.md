# ASG Pay v2 · Agent Wallet on eve (Vercel challenge 03: "An agent inside your app")

**Pitch:** ASG Pay is the banking layer for autonomous agents. Any eve agent on Vercel gets a wallet,
virtual cards, spending policies and x402 / Stripe MPP payments in a few lines: drop the tools in
`agent/tools/`, and the agent can pay for APIs for the signed-in user, inside guardrails it can't bypass.

Built with: eve (Vercel agent framework) + eve Web Chat channel (Next.js) + AI Gateway model + `@asgcard/pay`.

## What's real vs demo
| Piece | Status |
|---|---|
| eve agent, 5 typed tools, web chat UI (`apps/web`) | real |
| Spending policy (per-tx cap, budget, destination allowlist) | **real** `PolicyEngine` from `@asgcard/pay` (fail-closed) |
| Network | **Base only.** Base Sepolia (testnet demo, default); Base mainnet (`ASGPAY_NETWORK=base`) is the production target. Other chains are refused (try `/solana-data`) |
| Agent wallet address | **real** Base address from `EvmPaymentAdapter` (testnet; key in memory only) |
| HTTP 402 flow | real HTTP: tool calls the API, parses the x402 challenge, checks policy, retries with `X-PAYMENT` |
| Fiat on-ramp | **Wert, real sandbox**: server creates a Wert session (`partner-sandbox.wert.io/api/external/hpp/create-session`, API key server-side only); `/fund?session=…` opens the official Wert widget SDK with `origin: https://sandbox.wert.io`. Sandbox = test token `TT` on `base_sepolia` (Wert sandbox has no USDC on Base); the demo has no production Wert path. ASG Fund link kept as secondary placeholder |
| Card issuing, on-chain settlement | **DEMO / simulated** (labeled in every result). Real issuing needs `@asgcard/sdk` + `ASG_API_KEY` |
| Paid API | local mock x402 server `scripts/mock-402.mjs` |

Testnets only. No real funds move. State is in memory (resets on restart, shared across chats).

## Wert config (`.env.local`, git-ignored, chmod 600, never commit)
Sandbox only: `WERT_ENV=sandbox` (anything else = preview, no Wert call), `WERT_SANDBOX_PARTNER_ID`, `WERT_SANDBOX_API_KEY`.
The demo never reads the production `WERT_PARTNER_ID` / `WERT_API_KEY` and has no production Wert path; `/fund` always
opens the sandbox widget and ignores any `env` URL parameter.

## Run
```bash
npm install
npm run mock402                  # terminal 1: paywalled API on :4021 ($0.50 /premium-data, $2 /gpu-quote, $9 /expensive, $1 /solana-data on Solana → refused)
# terminal 2, with a model key:
AI_GATEWAY_API_KEY=... npm run dev:web -- -p 3000
# ...or offline, no key (deterministic scripted model, same tools):
npm run demo:web
# open http://localhost:3000
```
Terminal REPL instead of web: `npm exec -- eve dev` (or `ASGPAY_SCRIPTED_MODEL=1 npm exec -- eve dev --no-ui` + `npm run demo:chat`).

Deploy later (needs Vercel account linked): `npx eve link` then `npx eve deploy`; set `AI_GATEWAY_API_KEY`
(or rely on Vercel OIDC for AI Gateway) and swap `placeholderAuth()` in `agent/channels/eve.ts` for real auth.
The mock 402 server is local only; point the demo at a public x402 endpoint when deployed.

## Public demo prompts (Vercel)
1. Give my agent a $20 card with a $5 per-transaction limit, then pay this 402 API https://asgpay-v2-demo.vercel.app/api/paid/premium-data
2. Now pay https://asgpay-v2-demo.vercel.app/api/paid/expensive
3. Now pay https://asgpay-v2-demo.vercel.app/api/paid/solana-data
4. Fund my agent with $25
5. What's my balance?

The paid demo API now lives inside the web app at `/api/paid/[resource]` (`scripts/mock-402.mjs` stays for local use).
Public chat auth is `none()`: each chat session is an anonymous DEMO user with its own durable eve state.

## 60-second demo script
1. (5s) "Agents can't open bank accounts. ASG Pay gives any eve agent a wallet, cards and guardrails."
2. (15s) Type: **"Give my agent a $20 card with a $5 per-transaction limit, then pay this 402 API http://localhost:4021/premium-data"**
   → card issued, policy set by ASG Pay's PolicyEngine, the API answered 402, the agent paid $0.50 and got the data.
3. (15s) Type: **"Now pay http://localhost:4021/expensive"** → ⛔ blocked: $9 is over the $5 cap. "Fail-closed: the agent can't overspend."
4. (10s) Type: **"Now pay http://localhost:4021/solana-data"** → ⛔ refused: ASG Pay v2 runs on Base only.
5. (10s) Type: **"Fund my agent with $25"** → click the link → the Wert on-ramp opens (card → USDC on Base into the agent wallet; sandbox now).
6. (5s) Type: **"What's my balance?"** → $19.50 left, 1 payment.
7. (5s) "That's 5 files in `agent/tools/`. `npm i @asgcard/pay` — pay.asgcard.dev. ASG Compute: also building GPU compute rails in LATAM."

## Files
- `agent/tools/issue_virtual_card.ts`, `set_spending_policy.ts`, `check_balance.ts`, `create_funding_link.ts`, `pay_402.ts`
- `agent/lib/asgpay.ts`: shared state, wallet, PolicyEngine
- `agent/agent.ts`: model choice (AI Gateway model, or scripted fallback with `ASGPAY_SCRIPTED_MODEL=1`)
- `scripts/mock-402.mjs`, `scripts/demo-chat.mjs`

Note: `@asgcard/pay@0.3.0`'s ESM build uses extensionless imports that fail under Node ESM, so the
tools load the CJS build via `createRequire` (see `agent/lib/asgpay.ts`). Worth fixing upstream.
