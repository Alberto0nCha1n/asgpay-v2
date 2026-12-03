// Security review M1, M2, L3: Wert credential isolation and /api/wert/session request checks.
// Run: npm test. fetch is stubbed: no request ever reaches Wert (sandbox or production).
import test from "node:test";
import assert from "node:assert/strict";

const FAKE = { prodKey: "test-not-a-real-prod-key", prodPartner: "test-prod-partner", sbxKey: "test-not-a-real-sandbox-key", sbxPartner: "test-sandbox-partner" };
const WERT_VARS = ["WERT_ENV", "WERT_API_KEY", "WERT_PARTNER_ID", "WERT_SANDBOX_API_KEY", "WERT_SANDBOX_PARTNER_ID", "VERCEL_ENV", "WERT_BTC_ENABLED"];
function setEnv(env: Record<string, string>) {
  for (const k of WERT_VARS) delete process.env[k];
  Object.assign(process.env, env);
}

const wertCalls: { url: string; key: string | null; body: string }[] = [];
let wertReply: () => Response = () => Response.json({ sessionId: "s_test", requestId: "r_test" });
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  wertCalls.push({ url: String(input), key: new Headers(init?.headers).get("x-api-key"), body: String(init?.body ?? "") });
  return wertReply();
}) as typeof fetch;

const { wertConfig } = await import("@/lib/config");
const { sameOriginCheck, wertErrorMessage } = await import("@/lib/wert-guard");
const route = await import("@/app/api/wert/session/route");

test("M2: sandbox never falls back to production credentials (any WERT_ENV)", () => {
  for (const WERT_ENV of ["sandbox", "production", ""]) {
    setEnv({ WERT_ENV, WERT_API_KEY: FAKE.prodKey, WERT_PARTNER_ID: FAKE.prodPartner });
    const c = wertConfig("sandbox");
    assert.equal(c.env, "sandbox");
    assert.equal(c.configured, false, `WERT_ENV=${WERT_ENV}`);
    assert.equal(c.apiKey, "");
  }
  setEnv({ WERT_API_KEY: FAKE.prodKey, WERT_PARTNER_ID: FAKE.prodPartner }); // local dev without WERT_ENV = sandbox
  assert.equal(wertConfig(null).configured, false);
});

test("M2: production never uses sandbox credentials, and needs its own", () => {
  setEnv({ WERT_ENV: "production", WERT_SANDBOX_API_KEY: FAKE.sbxKey, WERT_SANDBOX_PARTNER_ID: FAKE.sbxPartner });
  const c = wertConfig(null);
  assert.equal(c.env, "production");
  assert.equal(c.configured, false);
  setEnv({ WERT_ENV: "production", WERT_API_KEY: FAKE.prodKey, WERT_PARTNER_ID: FAKE.prodPartner, WERT_SANDBOX_API_KEY: FAKE.sbxKey, WERT_SANDBOX_PARTNER_ID: FAKE.sbxPartner });
  assert.equal(wertConfig(null).apiKey, FAKE.prodKey);
  assert.equal(wertConfig("sandbox").apiKey, FAKE.sbxKey);
});

test("M2: production Wert credentials are refused on Vercel preview/development deployments", () => {
  for (const VERCEL_ENV of ["preview", "development"]) {
    setEnv({ WERT_ENV: "production", VERCEL_ENV, WERT_API_KEY: FAKE.prodKey, WERT_PARTNER_ID: FAKE.prodPartner });
    const c = wertConfig(null);
    assert.equal(c.configured, false);
    assert.equal(c.apiKey, "");
  }
  setEnv({ WERT_ENV: "production", VERCEL_ENV: "production", WERT_API_KEY: FAKE.prodKey, WERT_PARTNER_ID: FAKE.prodPartner });
  assert.equal(wertConfig(null).configured, true);
});

const req = (headers: Record<string, string>, body: unknown = { toAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", toAmount: "25", toToken: "USDC", toChain: "Base", mode: "sandbox" }) =>
  new Request("https://asgpay-fund.vercel.app/api/wert/session", { method: "POST", headers: { "content-type": "application/json", host: "asgpay-fund.vercel.app", ...headers }, body: JSON.stringify(body) });

test("M1: sameOriginCheck requires a same-origin Origin (missing / null / foreign / http-on-Vercel rejected)", () => {
  setEnv({ VERCEL_ENV: "production" });
  assert.equal(sameOriginCheck(req({})), false, "missing Origin");
  assert.equal(sameOriginCheck(req({ origin: "null" })), false, "Origin: null");
  assert.equal(sameOriginCheck(req({ origin: "https://evil.example" })), false);
  assert.equal(sameOriginCheck(req({ origin: "https://asgpay-fund.vercel.app.evil.example" })), false);
  assert.equal(sameOriginCheck(req({ origin: "http://asgpay-fund.vercel.app" })), false);
  assert.equal(sameOriginCheck(req({ origin: "https://asgpay-fund.vercel.app", "sec-fetch-site": "cross-site" })), false);
  assert.equal(sameOriginCheck(req({ origin: "https://asgpay-fund.vercel.app", "sec-fetch-site": "same-origin" })), true);
  assert.equal(sameOriginCheck(req({ origin: "https://asgpay-fund.vercel.app" })), true);
});

test("M1: /api/wert/session rejects a request without Origin before calling Wert", async () => {
  setEnv({ WERT_SANDBOX_API_KEY: FAKE.sbxKey, WERT_SANDBOX_PARTNER_ID: FAKE.sbxPartner });
  wertCalls.length = 0;
  const r = await route.POST(req({ "x-real-ip": "203.0.113.1" }) as never);
  assert.equal(r.status, 403);
  assert.equal(wertCalls.length, 0);
});

test("same-origin sandbox request reaches only the Wert SANDBOX with the sandbox key", async () => {
  setEnv({ WERT_ENV: "production", WERT_API_KEY: FAKE.prodKey, WERT_PARTNER_ID: FAKE.prodPartner, WERT_SANDBOX_API_KEY: FAKE.sbxKey, WERT_SANDBOX_PARTNER_ID: FAKE.sbxPartner });
  wertCalls.length = 0;
  const r = await route.POST(req({ origin: "https://asgpay-fund.vercel.app", "x-real-ip": "203.0.113.2" }) as never);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.env, "sandbox");
  assert.equal(j.origin, "https://sandbox.wert.io");
  assert.equal(wertCalls.length, 1);
  assert.equal(new URL(wertCalls[0].url).host, "partner-sandbox.wert.io");
  assert.equal(wertCalls[0].key, FAKE.sbxKey);
});

test("L3: Wert's error text is not relayed to the client", async () => {
  setEnv({ WERT_SANDBOX_API_KEY: FAKE.sbxKey, WERT_SANDBOX_PARTNER_ID: FAKE.sbxPartner });
  wertReply = () => Response.json({ message: "internal partner config detail XYZ" }, { status: 400 });
  const r = await route.POST(req({ origin: "https://asgpay-fund.vercel.app", "x-real-ip": "203.0.113.3" }) as never);
  wertReply = () => Response.json({ sessionId: "s_test" });
  assert.equal(r.status, 502);
  const text = await r.text();
  assert.ok(!text.includes("XYZ"), text);
  assert.match(wertErrorMessage("commodity-network pair is disabled"), /not available for this coin/);
});
