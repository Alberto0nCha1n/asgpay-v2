// Security review M3: previews / dev / tests must never use the production policy Blob store.
// Run: npm test. Tokens below are fake placeholders; any network call fails the test.
import test from "node:test";
import assert from "node:assert/strict";

const networkCalls: string[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  networkCalls.push(String(input instanceof Request ? input.url : input));
  throw new Error("network disabled in tests");
}) as typeof fetch;

const PROD = "vercel_blob_rw_PRODSTORE1_fakefakefakefake";
const PREV = "vercel_blob_rw_PREVSTORE2_fakefakefakefake";
const PROD_AGAIN = "vercel_blob_rw_prodstore1_differentsecretfake";

const { resolveStore, blobStoreId, storeKind } = await import("@/lib/policy-store");
const { createPolicy, getPolicy } = await import("@/lib/policy");

test("blobStoreId parses the store id like @vercel/blob does", () => {
  assert.equal(blobStoreId(PROD), "prodstore1");
  assert.equal(blobStoreId("not-a-token"), null);
  assert.equal(blobStoreId(undefined), null);
});

test("production uses the production store, and only production", () => {
  assert.deepEqual(resolveStore({ VERCEL_ENV: "production", BLOB_READ_WRITE_TOKEN: PROD }), { kind: "vercel-blob", token: PROD, scope: "production" });
  assert.equal(resolveStore({ VERCEL_ENV: "production" }).kind, "memory");
});

test("preview / development / local / unset never use BLOB_READ_WRITE_TOKEN", () => {
  for (const VERCEL_ENV of ["preview", "development", undefined, "", "Production"]) {
    const c = resolveStore({ VERCEL_ENV, BLOB_READ_WRITE_TOKEN: PROD });
    assert.equal(c.kind, "memory", `VERCEL_ENV=${VERCEL_ENV}`);
  }
});

test("non-production uses a separate PREVIEW_BLOB_READ_WRITE_TOKEN store", () => {
  assert.deepEqual(resolveStore({ VERCEL_ENV: "preview", BLOB_READ_WRITE_TOKEN: PROD, PREVIEW_BLOB_READ_WRITE_TOKEN: PREV }), { kind: "vercel-blob", token: PREV, scope: "non-production" });
  assert.deepEqual(resolveStore({ VERCEL_ENV: "development", PREVIEW_BLOB_READ_WRITE_TOKEN: PREV }), { kind: "vercel-blob", token: PREV, scope: "non-production" });
});

test("a 'preview' token that points at the production store is refused", () => {
  assert.equal(resolveStore({ VERCEL_ENV: "preview", BLOB_READ_WRITE_TOKEN: PROD, PREVIEW_BLOB_READ_WRITE_TOKEN: PROD }).kind, "memory");
  assert.equal(resolveStore({ VERCEL_ENV: "preview", BLOB_READ_WRITE_TOKEN: PROD, PREVIEW_BLOB_READ_WRITE_TOKEN: PROD_AGAIN }).kind, "memory");
});

test("end to end: on a preview with the production token present, policies go to memory, never to Blob", async () => {
  process.env.VERCEL_ENV = "preview";
  process.env.BLOB_READ_WRITE_TOKEN = PROD;
  delete process.env.PREVIEW_BLOB_READ_WRITE_TOKEN;
  try {
    assert.equal(storeKind(), "memory");
    const r = await createPolicy({ agentName: "preview-test", maxPerTransactionUsd: 5 });
    assert.ok(r.ok);
    assert.equal(r.storage, "memory");
    assert.ok(await getPolicy(r.policy.id));
    assert.deepEqual(networkCalls, []);
  } finally {
    delete process.env.VERCEL_ENV;
    delete process.env.BLOB_READ_WRITE_TOKEN;
  }
});
