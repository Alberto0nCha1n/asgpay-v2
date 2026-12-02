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
| **Multichain funding with Bitcoin (Dec 1)** | Asked by Alberto on Dec 1: Wert supports a Bitcoin on-ramp, which is good marketing, and the user or agent should choose the blockchain and the coin. USDC on Base stays the default so existing links keep working. |
| **No swaps or bridges in ASG Pay Fund (Dec 1)** | The v1 swap and bridge code is not in the published `@asgcard/pay` package and needs OKX OnchainOS credentials and a signer. Exposing it would claim something that does not work here. |
| **Spend policies as a check API (Dec 1)** | Asked by Alberto on Dec 1. ASG Pay Fund does not make payments, so the policy is enforced by the agent or wallet asking `/check` before paying. This is stated in the UI, API and agent docs. |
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
- The repository was pushed to GitHub as a private repo (`Alberto0nCha1n/asgpay-v2`).

### Dec 1, 2026: multichain and Bitcoin

At 17:47 PST Alberto asked to make ASG Pay Fund multi-coin and multi-network, mainly to add Bitcoin because Wert has a Bitcoin on-ramp, to let the user or agent pick the blockchain and the coin, and to check the v1 swap and multichain skill. Shortly after, he asked for agent spend policies in the same update. Work was done on the branch `feat/multichain-btc`.

**v1 audit** (repos `ASGCompute-ows-agent-pay` and `asg-pay-public`, npm `@asgcard/pay` 0.3.0):

- `@asgcard/pay` has payment adapters for EVM (Base, Arbitrum, Optimism, Ethereum, Polygon, X Layer and their testnets; Circle USDC addresses), Stellar (XLM, USDC), Solana (SOL, USDC) and Stripe MPP. There is **no Bitcoin**.
- Swap and bridge code exists only in the repository source (`src/providers/onchainos.ts`, an OKX OnchainOS DEX aggregator, and `src/providers/bridge.ts`). Both need OnchainOS API credentials and a signer, and **neither is in the published npm package** (the 0.3.0 tarball has no `providers/` folder).
- Uniswap V3 swaps appear only in a hackathon example (`examples/xlayer-uniswap-agent.ts`) and in README text about a `pay-with-any-token` skill; it is not an SDK API.
- `asg-pay-public` is documentation only (the Stellar-settled gateway at fund.asgcard.dev with a Wormhole bridge); its source is not in the repo.
- Reused: the fail-closed `PolicyEngine` (per-transaction cap, budget, destination allowlist) and the USDC contract addresses. The request-URI builders in v1 have no Bitcoin, so BIP-21 was written here.

**Wert findings** ([supported coins and blockchains](https://docs.wert.io/docs/supported-coins-and-blockchains), [fiat on-ramp](https://docs.wert.io/docs/fiat-onramp)):

- Production has `BTC` on `bitcoin`, and USDC, ETH, USDT, POL and SOL on the networks used here.
- The sandbox has **no BTC** and no USDC on these networks; it uses its Test Token `TT` and testnet native coins.
- The minimum `currency_amount` is $1, or **$30 for BTC**.

**Built:**

- `lib/assets.ts`: a registry of 6 networks and 12 network/coin pairs with contract addresses, CAIP-2 IDs, explorers and the Wert production and sandbox codes per pair.
- Address validation per network in `lib/chains.ts`: Bitcoin mainnet (bech32 BIP-173, bech32m BIP-350 for Taproot, Base58Check), Solana (base58, 32 bytes), EVM (EIP-55). Payment URIs: EIP-681 (ERC-20 and native), BIP-21, Solana Pay.
- Links, the Wert session route, the REST API and the MCP tool accept a network and a coin, or `ANY` to let the payer choose. The page has a network and coin picker and a coin switcher.
- Spend policies: `/policy` page, `/api/policies` REST routes and 4 MCP tools, stored in a private Vercel Blob store (`asgpay-fund-policies`, created for the `asgpay-fund` project), with the `@asgcard/pay` `PolicyEngine` for the per-transaction cap, allowlist and rolling limits.
- Updated agent docs (`/agents.md`, `/llms.txt`, `/openapi.json` 0.3.0) and the "Connect your agent" panel.

**Tested without real money:** local tests of every validation path and policy decision; the card checkout was only tested in the Wert sandbox and stopped at the payment step. BTC card checkout cannot be tested in the sandbox.

### Dec 1, 2026: production release (multichain, Bitcoin, spend policies)

At 18:17 PST Alberto said Wert had confirmed they work with Bitcoin and to proceed. PR #1 (`feat/multichain-btc`) was merged into `main` at 18:18 PST (merge commit `b7d38da`). ASG Pay Fund was deployed to production at https://asgpay-fund.vercel.app (deployment `dpl_5ioijrBW8DeHpfugYaRVUDVsxAg3`, target `production`). Wert production key handling was not changed.

Verified on production: `/api/assets` lists all 12 pairs including BTC; old Base USDC links still work; BTC funding pages render on desktop and mobile (BIP-21 QR, no payment made); `/policy`, `/llms.txt`, `/agents.md` and `/openapi.json` 0.3.0 are live; MCP tools `list_supported_assets`, `create_spend_policy` and `check_payment` work (policies stored in the private Blob store). A Base USDC card checkout opened the production Wert widget (`commodity: USDC`, `network: base`) and was stopped at the phone-login step, with no payment.

**BTC card checkout is not live yet.** Posting a session for `commodity: BTC` / `network: bitcoin` is rejected by Wert with HTTP 422 `commodity-network pair is disabled` on this partner account. The page still offers the crypto (BIP-21) path. Alberto should ask Wert to enable the BTC/bitcoin pair on the production partner account. A small follow-up on this branch of work relays that Wert error text in the UI instead of only "422".

Later the same evening, funding copy and the BTC link page were updated so they no longer say BTC card checkout works. Bitcoin links are funded by a direct BTC transfer (QR / BIP-21); the page shows a clear "card coming soon" state and does not offer the card button. Re-enable with `WERT_BTC_ENABLED=true` after Wert turns the pair on (that also restores the $30 card minimum). `/llms.txt`, `/agents.md`, OpenAPI, MCP tool descriptions, the Connect panel and the docs were updated to match.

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

### Wert sandbox has no BTC

Sandbox BTC links cannot offer a card checkout. **Fix:** the API returns `cardAvailable: false`. Production later also hides the BTC card button until `WERT_BTC_ENABLED` is set, because Wert rejected the pair on this partner account.

### Volatile coins and amounts

There is no price oracle, so a link cannot convert $50 into an exact BTC, ETH, POL or SOL amount. **Fix:** stablecoin URIs carry the exact amount; for volatile coins the page shows "send about $X worth" and leaves the amount to the payer's wallet. Wert's card checkout converts USD itself.

### `@asgcard/pay` in the funding app

The same packaging problem as in the demo. **Fix:** `lib/policy.ts` loads only `dist/cjs/policy.js` with `createRequire`; `next.config.ts` marks the package as external and adds the needed files to the function traces. If the engine cannot load, every check is denied.

## Security posture

- No secrets in the repo; only `.env.example` files with empty placeholders. Wert credentials are server-side environment variables.
- Funding links are stateless; the verify-the-address note is shown in the UI, REST and MCP responses.
- The demo is sandbox-only.
- Same-origin check and size limits on the Wert session route; best-effort per-instance rate limits on the API.
- Spend-policy tokens are random, shown once, stored only as SHA-256 hashes and compared in constant time. The Blob store is private.

## Next steps

- **AI Gateway live model:** connect a real AI Gateway key (or Vercel OIDC) so the eve demo uses an LLM instead of the scripted model. Choose an expiry for the key.
- **Rotate the Wert production API key** and redeploy with the new value (open item).
- **Vercel Firewall rate limit** on `/api/wert/session` and `/api/links`. The in-code limiter is per instance only.
- **Custom domain** for the funding app and the demo (both currently use `*.vercel.app`; the domain must also be allowed in Wert).
- **Upstream fixes:** the `@asgcard/pay` ESM bug and Base support in `fund.asgcard.dev` / `@asgcard/fund`.
- **Real card issuing and settlement** in the demo (needs `@asgcard/sdk` and an ASG API key).
- **Wert partner settings for new coins:** the production update is live. Wert still returns `commodity-network pair is disabled` for `BTC` on `bitcoin` on this partner account, so BTC card checkout cannot open until they enable that pair. USDC on Base card checkout works. Confirm the other new coins the same way before relying on them.
- **Wire spend policies into the agent demo** so `pay_402` calls `/api/policies/{id}/check` instead of its in-session engine, and add an owner-approval flow for `require_approval`.
- **Swaps:** if wanted, publish the v1 OnchainOS swap and bridge providers in `@asgcard/pay` first, then expose them.
- Fill in a license for this repo.
