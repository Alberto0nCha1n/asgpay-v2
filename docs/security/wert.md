# Wert credentials and the card-session endpoint

Covers security review findings **M1** (scripts could create Wert sessions without an `Origin`), **M2** (sandbox paths could fall back to the production key), **L3** (Wert error text relayed to clients) and **L8** (demo `/fund` took `env` from the URL).

## Rules the code enforces

**apps/fund** (`lib/config.ts`, `lib/wert-guard.ts`, `app/api/wert/session/route.ts`)
- Sandbox reads **only** `WERT_SANDBOX_PARTNER_ID` / `WERT_SANDBOX_API_KEY`; production reads **only** `WERT_PARTNER_ID` / `WERT_API_KEY`. No fallback in either direction. Missing credentials = `configured: false` = card checkout refused (`503`).
- Production credentials are never read on a Vercel **preview** or **development** deployment (`VERCEL_ENV`), even if `WERT_ENV=production` is set there. Off Vercel, `WERT_ENV` decides.
- `POST /api/wert/session` requires an `Origin` header whose host equals the request host (HTTPS on Vercel); a missing `Origin`, `Origin: null`, a foreign origin or `Sec-Fetch-Site` other than `same-origin` gets `403` before anything else runs. This blocks CSRF and casual scripts; a script can still forge headers, so the route also needs the Firewall rate limit ([rate-limits.md](rate-limits.md)) and, ideally, BotID (below).
- Wert error details are logged on the server only; the client gets a generic message ("not available for this coin" or "temporarily unavailable").

**apps/agent-demo** (`agent/lib/wert-sandbox.ts`, `apps/web/app/fund/page.tsx`)
- Sandbox only. `WERT_ENV=sandbox` + `WERT_SANDBOX_API_KEY` creates sessions at `partner-sandbox.wert.io`; any other value (including `production`) means preview, no Wert call. `WERT_API_KEY` / `WERT_PARTNER_ID` are never read.
- `/fund` always opens the sandbox widget with `WERT_SANDBOX_PARTNER_ID`; it ignores any `env` URL parameter and only accepts a well-formed session ID.

## Environment variables (names only; values live in Vercel → Project → Settings → Environment Variables)

| Project | Variable | Production | Preview | Development | Notes |
|---|---|---|---|---|---|
| asgpay-fund | `WERT_ENV` | `production` | unset (or `sandbox`) | unset | |
| asgpay-fund | `WERT_PARTNER_ID` | ✔ | ✘ | ✘ | production partner |
| asgpay-fund | `WERT_API_KEY` (sensitive) | ✔ | ✘ | ✘ | **production key, rotate (GB-14)** |
| asgpay-fund | `WERT_SANDBOX_PARTNER_ID` | ✔ | optional | optional | used by `mode=sandbox` links |
| asgpay-fund | `WERT_SANDBOX_API_KEY` (sensitive) | ✔ | optional | optional | sandbox key only |
| asgpay-fund | `WERT_BTC_ENABLED` | off until Wert enables BTC (GB-18) | ✘ | ✘ | |
| asgpay-v2-demo | `WERT_ENV` | `sandbox` | `sandbox` | `sandbox` | anything else = preview |
| asgpay-v2-demo | `WERT_SANDBOX_PARTNER_ID` | ✔ | ✔ | ✔ | **new on this project** |
| asgpay-v2-demo | `WERT_SANDBOX_API_KEY` (sensitive) | ✔ | ✔ | ✔ | **new on this project** |
| asgpay-v2-demo | `WERT_PARTNER_ID`, `WERT_API_KEY`, `WERT_DESTINATION_ADDRESS` | ✘ | ✘ | ✘ | **remove**: no longer read by the demo |

## Manual steps for Alberto (in this order)

1. **asgpay-v2-demo:** add `WERT_SANDBOX_PARTNER_ID` and `WERT_SANDBOX_API_KEY` (the Wert **sandbox** credentials, the same ones asgpay-fund uses for `mode=sandbox`) for Production and Preview. Until they exist, the demo's Wert step shows "preview" instead of opening the sandbox widget after this change is deployed.
2. **asgpay-v2-demo:** delete `WERT_API_KEY` and `WERT_PARTNER_ID` (Production and Preview). If the value in the demo's `WERT_API_KEY` was ever the **production** key (the review could not tell without decrypting it), treat that key as exposed and include it in step 3.
3. **Rotate the Wert production API key (GB-14):** create a new production key in the Wert partner dashboard, set it as `WERT_API_KEY` on asgpay-fund (**Production only**, sensitive), redeploy asgpay-fund, check a production Base USDC card checkout opens (stop at phone login, no payment), then revoke the old key in Wert.
4. Keep every `WERT_*` production variable on asgpay-fund scoped to **Production** only (it is today).
5. Optional, recommended: enable **BotID** on the card button (below).

## Optional: Vercel BotID on the card button

Not installed in this PR (it adds a dependency and needs a deploy to verify). The route already calls a `botCheck()` hook, so enabling it is small:

1. `npm i botid` in `apps/fund`.
2. Create `apps/fund/instrumentation-client.ts`:
   ```ts
   import { initBotId } from "botid/client/core";
   initBotId({ protect: [{ path: "/api/wert/session", method: "POST" }] });
   ```
3. In `apps/fund/lib/wert-guard.ts`, make `botCheck` call `checkBotId()` from `botid/server` and return `!isBot`.
4. Deploy a preview, test the card button in the Wert sandbox (stop before payment), and check a `curl` POST gets `403`.

Optional extra hardening: only open production card checkout for addresses registered in a spend policy's `wallets` (not implemented).
