# Payer safety and security headers

Fixes for findings **M4, M7, L4 and L7** of the Dec 2, 2026 security review. Code: `apps/fund/lib/destinations.ts`, `apps/fund/lib/labels.ts`, `apps/fund/lib/csp.ts`, `apps/fund/proxy.ts`, `apps/agent-demo/apps/web/proxy.ts`.

## Destinations that are refused (M4)

Every funding link goes through `resolveTarget` (REST `/api/links`, MCP `create_funding_link`, the funding page, the QR route and `/api/wert/session`). After the address is validated for its network, these are refused with `400` (or an error card on the page):

| Network | Refused |
|---|---|
| EVM (Base, Ethereum, Arbitrum, Polygon) | Every token contract in `lib/assets.ts` (USDC, USDT), WETH / WPOL / the Polygon POL token contract, burn addresses (`0x…dEaD`, `0xdEAD…2069`), the `0xEeee…EeE` native-token placeholder, `0xFFFF…FFFF`, precompiles `0x01`–`0x11` and `0x100`, OP-stack predeploys `0x4200…00xx`. The zero address was already refused. |
| Solana | Listed mints (USDC), the USDT and wrapped-SOL mints, the SPL Token, Token-2022 and Associated Token programs, the incinerator, the Vote, Stake and Compute Budget programs and common sysvars. |
| Bitcoin | `1BitcoinEaterAddressDontSendf59kuE`, `1CounterpartyXXXXXXXXXXXXXXXUWLpVr`, and any address whose hash or witness program is all zeros. |

This is a deny list of known mistakes, not a guarantee: a payer still has to check that the address belongs to the agent they mean to fund.

## Unverified labels (M4)

`agentName` and `memo` are written by whoever creates the link. They are:

- length-limited (64 and 140 characters) and stripped of control characters and `<` `>`;
- refused at creation (REST and MCP) when they mention ASG Pay, ASG Card, ASG Compute, a standalone "ASG" (including look-alikes such as `4SG`, `A.S.G` or full-width letters), Wert or Vercel, or contain a URL or domain;
- on the page, shown with an **unverified** badge and the note "Name and note are set by whoever created this link. ASG Pay has not verified them." A hand-built URL that carries a brand name or a link in either field is not rendered: the page shows "Name hidden" and a warning instead.

## No per-request state in module scope (L4)

The funding page used a module-level `let BASE` for the site URL shown in "Connect your agent". It is now a local value passed as a prop, so concurrent requests cannot see each other's value. A test fails if `app/page.tsx` gets a top-level `let` or `var` again.

## Card checkout claims (L7)

Production card checkout is offered only for pairs verified end to end (the widget opened and the test stopped before payment). Today that is **USDC on Base** (`wertProductionVerified` in `lib/assets.ts`). Other pairs stay crypto-transfer-only in production until they are verified and then enabled with:

| Variable | Project | Environment | Value |
|---|---|---|---|
| `WERT_PRODUCTION_PAIRS` | asgpay-fund | Production | Optional, comma-separated `network:ASSET`, e.g. `ethereum:USDC,base:ETH` |
| `WERT_BTC_ENABLED` | asgpay-fund | Production | Unchanged: `true` only after Wert enables BTC on bitcoin |

`/api/assets` (`card.production`), the link responses (`cardAvailable`), the MCP tool descriptions, `/openapi.json`, `/llms.txt`, `/agents.md` and the page copy all read the same function (`productionCardEnabled`), so they never claim more than the code offers. Sandbox test checkout is unchanged.

**Behaviour change:** before this change production links for ETH, USDT, POL, SOL and non-Base USDC showed a card button. They now show only the crypto transfer until the pair is added to `WERT_PRODUCTION_PAIRS`.

## Security headers (M7)

Both apps (`asgpay-fund` and the agent demo) send:

| Header | Value |
|---|---|
| `Content-Security-Policy` (HTML pages, per request, from `proxy.ts`) | `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self'; connect-src 'self'; frame-src https://widget.wert.io https://sandbox.wert.io; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` |
| `Content-Security-Policy` (API routes and text endpoints, static) | `default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | camera, microphone and payment only for the page and the two Wert widget origins (the widget needs them for KYC and card payment); geolocation, USB and topics off |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` |

Notes:

- Next.js reads the nonce from the request's CSP header and adds it to its own scripts; `'strict-dynamic'` lets those scripts load the app's chunks. Pages are rendered per request (the fund pages already were; the demo layout now calls `connection()`).
- The demo also allows `'wasm-unsafe-eval'` for the chat's syntax highlighter. `next dev` adds `'unsafe-eval'` and `ws:` for hot reload; builds never do.
- `style-src 'unsafe-inline'` stays because React `style` props and the Wert initializer set inline styles. Scripts are the part that matters for XSS.
- Images in agent chat replies are limited to the demo's own origin (`img-src`), which also stops markdown images from leaking data to other hosts.
- Adding a third-party script, font, image host or iframe now needs a CSP change in `lib/csp.ts`.
