// Security review M2: the demo must only ever use the Wert SANDBOX, whatever the env says.
// Run: npm test (node --test; fetch is injected, nothing leaves the machine).
import test from "node:test";
import assert from "node:assert/strict";
import { wertSandboxOnramp } from "../agent/lib/wert-sandbox.ts";

const FAKE_PROD_KEY = "test-not-a-real-production-key";
const FAKE_SANDBOX_KEY = "test-not-a-real-sandbox-key";
const WALLET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

function recorder() {
  const calls: { url: string; apiKey: string | null }[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    calls.push({ url, apiKey: new Headers(init.headers).get("x-api-key") });
    return Response.json({ sessionId: "sbx_session_1234" });
  };
  return { calls, fetchImpl };
}
const run = (env: Record<string, string>) => {
  const r = recorder();
  return wertSandboxOnramp({ amountUsd: 25, walletAddress: WALLET, appUrl: "https://demo.example", env, fetchImpl: r.fetchImpl }).then((res) => ({ res, calls: r.calls }));
};

test("WERT_ENV=production never reaches Wert and never sends the production key", async () => {
  const { res, calls } = await run({ WERT_ENV: "production", WERT_API_KEY: FAKE_PROD_KEY, WERT_PARTNER_ID: "prod-partner", WERT_DESTINATION_ADDRESS: WALLET });
  assert.equal(calls.length, 0);
  assert.match(res.mode, /PREVIEW/);
  assert.ok(!JSON.stringify(res).includes(FAKE_PROD_KEY));
});

test("sandbox without sandbox credentials does NOT fall back to WERT_API_KEY", async () => {
  const { res, calls } = await run({ WERT_ENV: "sandbox", WERT_API_KEY: FAKE_PROD_KEY, WERT_PARTNER_ID: "prod-partner" });
  assert.equal(calls.length, 0);
  assert.match(res.mode, /not configured/);
});

test("sandbox with sandbox credentials calls only partner-sandbox.wert.io, with the sandbox key", async () => {
  const { res, calls } = await run({ WERT_ENV: "sandbox", WERT_SANDBOX_API_KEY: FAKE_SANDBOX_KEY, WERT_API_KEY: FAKE_PROD_KEY });
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).host, "partner-sandbox.wert.io");
  assert.equal(calls[0].apiKey, FAKE_SANDBOX_KEY);
  assert.match(res.mode, /SANDBOX/);
  assert.equal("widgetLink" in res && res.widgetLink, "https://demo.example/fund?session=sbx_session_1234");
});

test("Wert errors are generic", async () => {
  const res = await wertSandboxOnramp({ amountUsd: 25, walletAddress: WALLET, appUrl: "x", env: { WERT_ENV: "sandbox", WERT_SANDBOX_API_KEY: FAKE_SANDBOX_KEY }, fetchImpl: async () => Response.json({ message: "partner config detail" }, { status: 422 }) });
  assert.equal("error" in res && res.error, "Could not create a Wert sandbox session. Try again later.");
});
