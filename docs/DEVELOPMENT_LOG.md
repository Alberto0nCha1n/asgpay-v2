# Development log

How ASG Pay v2 was built, in order. It was built in about a day and a half by Alberto Guerrero (CBO, ASG Compute) with an AI assistant working on a Linux box, at AWS re:Invent 2026 in Las Vegas, using Vercel's eve agent framework.

Times are US Pacific (PST). Where a time is given, it comes from file timestamps, screenshots, or the Vercel deployment history of the two projects. Where it was not recorded, only the day is given. Nothing here is an estimate of effort or results.

## Summary

- **Goal:** a public demo where AI agents can see what ASG Pay does, plus a production-ready way to fund an agent wallet.
- **Result:** two live Vercel projects, `asgpay-fund` (4 production deployments) and `asgpay-v2-demo` (11 production deployments), both created on Nov 30.
- **Not done:** the demo has no live LLM (scripted model), card issuing and settlement in the demo are simulated, and a few hardening items are open (see [Next steps](#next-steps)).

## Decisions

| Decision | Why |
|---|---|
| **Wert for the fiat on-ramp** | Chosen by Alberto on Nov 30. Card payments go through Wert's hosted widget, with the session created server-side. |
| **Base instead of Stellar for funding** | Chosen by Alberto on Nov 30 for a smoother funding experience. The existing funding page (`fund.asgcard.dev`) only accepted Stellar addresses. Stellar links are still handed off to `fund.asgcard.dev`. |
| **Stateless funding links** | No database and no accounts. The link carries the address and amount, which keeps the service simple and lets any agent create links. The cost is that the payer must verify the address, and the UI and API say so. |
| **A public API and an MCP server** | So agents can create funding links themselves: `POST /api/links`, `/api/mcp`, `/openapi.json`, `/llms.txt`, `/agents.md`. |
| **A sandbox-only demo** | The demo agent's wallet is an ephemeral test wallet. The funding link it creates is always `mode=sandbox`, so completing it can only use Wert's test checkout. No real money moves in the demo. |
| **eve with a scripted model** | There was no AI Gateway key available. `agent/agent.ts` has a deterministic scripted model that calls the same five tools, so the demo works without an LLM. With a key, the real model runs and the tools do not change. |
| **Sandbox links never use production credentials** | On a production deployment, `mode=sandbox` reads only its own `WERT_SANDBOX_*` variables and never falls back to the production key. The demo agent always requests `mode=sandbox`, and the card button refuses to open a non-sandbox checkout on a sandbox link. |
| **Real policy engine, simulated rails** | The spending policy uses the real `PolicyEngine` from `@asgcard/pay` (fail-closed). Card issuing and on-chain settlement are simulated and labelled DEMO everywhere. |

## Timeline

### Nov 30, 2026

| Time (PST) | What happened (source) |
|---|---|
| ~14:43 | The eve project (`asgpay-agent`) was created: earliest file timestamps. |
| 14:53 to 14:54 | First screenshots: the agent chat, and the Wert sandbox widget opening locally. |
| 15:03 to 15:06 | Vercel sign-in log and the first deploy file list were written. |
| 15:09 | First `asgpay-v2-demo` production deployment. Ten more followed through 17:34 (11 in total). |
| 15:14 to 15:46 | Screenshots of the deployed demo site at several design stages (v2 at 15:21, v3 at 15:26, v4 at 15:46), desktop and mobile. The v4 page has the hero, the demo video and a "Try it live" prompt list. |
| 15:47 | The 57-second demo video and its poster were produced. |
| 16:34 | First `asgpay-fund` production deployment (funding links for Base). |
| 16:35 | Screenshots of the Wert sandbox widget on the production URL, and of the invalid-address error. |
| 16:38 | A screenshot shows a funding link created by the demo agent opening the fund app in sandbox mode. |
| 16:39 | The notes and patch for `fund.asgcard.dev` were written (see [upstream](upstream/)). |
| 16:42 | Second `asgpay-fund` production deployment. A screenshot of the production Wert widget shows **"URL not in the whitelist"** ([screenshot](images/wert-url-not-in-whitelist.png)). |
| 16:43 | Screenshots of a `mode=sandbox` link on the production deployment: it opens the sandbox widget. |
| 17:29 | Screenshot of the production widget loading normally, after the domain was added to Wert's allowed domains ([screenshot](images/wert-production-widget-after-whitelist.png)). No payment was made. |
| 17:33 to 17:34 | `asgpay-fund` deployment at 17:33 and `asgpay-v2-demo` deployment at 17:34. Screenshots at 17:34 show the "Connect your agent" panel (MCP, REST, Prompt tabs) and the create-link form. |
| 17:36 | Screenshot of a sandbox link with the crypto section disabled. |
| 17:47 to 17:48 | The demo video was added to the fund app's `public/` folder and the app was redeployed (latest `asgpay-fund` deployment). |

### Dec 1, 2026

- The ASG Pay section (live link, MCP URL, REST path and `/llms.txt`) was added to the description of ASG Compute's Luma event for agents, so agents attending can test ASG Pay.
- Alberto asked for this repository and for the development to be documented. The code was copied from the two build folders, secrets were excluded, and the docs were written from the code and the records above.

## Problems and how they were fixed

### `@asgcard/pay` 0.3.0 does not load on Node ESM or on Vercel

The ESM build uses extensionless imports, which fail under Node ESM. The CommonJS entry point pulls in Solana dependencies that break on serverless (a `require` of an ESM-only `uuid`). **Fix:** `agent/lib/asgpay.ts` (`loadPay`) resolves the package and loads only the CommonJS files it needs, `policy.js` and `adapters/evm.js`, by path with `createRequire`. This is a workaround; the package should be fixed upstream.

### `fund.asgcard.dev` only accepts Stellar

Reading the deployed page bundle showed that `toAddress` is upper-cased and has to match a Stellar `G…` key; `toChain` is only a label. A `0x` address showed "Missing address". The page's source repository is private, and `@asgcard/fund` 1.0.3 only generates Stellar links. **Fix:** a separate Base-capable funding app (`apps/fund`) with the same query parameters (`agentName`, `toAddress`, `toAmount`, `toToken`, `toChain`), and a proposed patch for `@asgcard/fund` that routes Base links to it ([patch](upstream/asgcard-fund-base-links.patch), [notes](upstream/fund-asgcard-dev-base-support.md)). The patch is a proposal and has not been applied upstream.

### Wert widget: "URL not in the whitelist"

Wert only loads its production widget on domains registered with them. The first production attempt on the new Vercel domain showed the error above. **Fix:** the domain was added to Wert's allowed list, after which the widget loaded.

### Wert sandbox has no USDC on Base

The sandbox cannot be used with USDC on Base. **Fix:** sandbox mode uses Wert's Test Token (`TT`) on Base Sepolia, and production uses USDC on Base. The UI states which one is in use.

### Vercel connector: at most 4 files per upload call

The Vercel connector used for deploying accepted at most 4 files per call. **Fix:** the deploys used a small setup script that recreates the project files, including the demo video, during the install step on Vercel. Because of this, the production source for the two apps was not in git before this repository. This repo is now the source of truth.

### Wert sessions are short-lived and single-use

The session expires after 30 seconds, so the page creates a new session on each click instead of on page load.

## Security posture

- No secrets in the repo; only `.env.example` files with empty placeholders. Wert credentials are server-side environment variables.
- Funding links are stateless; the verify-the-address note is shown in the UI, REST and MCP responses.
- The demo is sandbox-only.
- Same-origin check and size limits on the Wert session route; best-effort per-instance rate limits on the API.

## Next steps

- **AI Gateway live model:** connect a real AI Gateway key (or Vercel OIDC) so the eve demo uses an LLM instead of the scripted model. Choose an expiry for the key.
- **Rotate the Wert production API key** and redeploy with the new value (open item).
- **Vercel Firewall rate limit** on `/api/wert/session` and `/api/links`. The in-code limiter is per instance only.
- **Custom domain** for the funding app and the demo (both currently use `*.vercel.app`; the domain must also be allowed in Wert).
- **Upstream fixes:** the `@asgcard/pay` ESM bug and Base support in `fund.asgcard.dev` / `@asgcard/fund`.
- **Real card issuing and settlement** in the demo (needs `@asgcard/sdk` and an ASG API key).
- Fill in a license for this repo.
