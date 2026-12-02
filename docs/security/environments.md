# Environments: policy storage and preview protection

Covers security review finding **M3**: previews and local dev shared the **production** spend-policy Blob store (`BLOB_READ_WRITE_TOKEN` is set on asgpay-fund for Production, Preview and Development), and Deployment Protection is off on both projects, so any preview URL from any branch was public and could read and write production policies and ledgers.

## What the code enforces (`apps/fund/lib/policy-store.ts`)

- `BLOB_READ_WRITE_TOKEN` (the production store) is used **only when `VERCEL_ENV=production`**. On previews, `vercel dev`, local dev and tests it is ignored even if present.
- Outside production the app uses `PREVIEW_BLOB_READ_WRITE_TOKEN` (a separate store) or, without it, memory. A `PREVIEW_BLOB_READ_WRITE_TOKEN` that points at the same store as the production token is refused.
- The token is always passed explicitly to `@vercel/blob`, so the SDK's own environment lookup (including OIDC with `BLOB_STORE_ID`) cannot pick a different store.

This protects production data as soon as it is deployed, before any of the manual steps below. Until step 1 is done, previews keep policies in memory (the `/policy` page shows its "memory only" warning there).

## Manual steps for Alberto (Vercel dashboard, no code)

1. **Separate Blob store for previews/dev.** Vercel → Storage → Create → Blob, name it e.g. `asgpay-fund-policies-preview`, access **private**. Connect it to **asgpay-fund** for **Preview** and **Development** only, with the environment-variable prefix `PREVIEW_BLOB` so the variable is named `PREVIEW_BLOB_READ_WRITE_TOKEN` (or add that variable by hand with the new store's read-write token, sensitive).
2. **Scope the production token to Production only.** asgpay-fund → Settings → Environment Variables → `BLOB_READ_WRITE_TOKEN` → untick Preview and Development (keep Production). Afterwards, `vercel env pull` on a laptop no longer downloads the production store token. Optional: if the production token was ever pulled to a laptop, rotate it (Storage → the store → Settings → regenerate the token) and update the Production variable.
3. **Enable Vercel Authentication for previews on both projects.** asgpay-fund and asgpay-v2-demo → Settings → Deployment Protection → **Vercel Authentication: Enabled**, scope **Standard Protection** (protects preview and generated deployment URLs; the production domains stay public, which a public payment page needs). Available on Hobby.
4. Redeploy asgpay-fund production only when you approve the PR; previews pick the change up automatically.

## How to verify (read-only, after the steps)

- Open a preview deployment URL while signed out of Vercel: you should get the Vercel login page.
- On a preview (signed in), `/policy` shows no "memory only" warning once step 1 is done, and a policy created there does **not** appear when you read the same ID on production.
- Production `/api/health` is unchanged; production `/policy` shows no memory warning.
