import "server-only";
// Persistence for spend policies: a private Vercel Blob store, or an in-memory map that is NOT persistent
// (lost on restart, not shared across instances).
//
// Environment isolation (security review M3): the PRODUCTION policy store (BLOB_READ_WRITE_TOKEN) is used only
// when VERCEL_ENV=production. Previews, `vercel dev`, local dev and tests never touch it, even if the production
// token is present in their environment: they use a separate store (PREVIEW_BLOB_READ_WRITE_TOKEN) or memory.
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";

export type StoreKind = "vercel-blob" | "memory";
export type Stored<T> = { value: T; etag: string | null };
export type StoreConfig = { kind: "memory"; reason: string } | { kind: "vercel-blob"; token: string; scope: "production" | "non-production" };

const mem = new Map<string, string>();

/** Store ID embedded in a Vercel Blob read-write token (`vercel_blob_rw_<storeId>_<secret>`), or null. */
export function blobStoreId(token: string | undefined): string | null {
  const m = /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(token ?? "");
  return m ? m[1].toLowerCase() : null;
}

/** Decide which policy store this deployment may use. Pure: takes the environment as input. */
export function resolveStore(env: Record<string, string | undefined> = process.env): StoreConfig {
  const prodToken = env.BLOB_READ_WRITE_TOKEN?.trim();
  if (env.VERCEL_ENV === "production") {
    return prodToken ? { kind: "vercel-blob", token: prodToken, scope: "production" } : { kind: "memory", reason: "no BLOB_READ_WRITE_TOKEN on production" };
  }
  const nonProd = env.PREVIEW_BLOB_READ_WRITE_TOKEN?.trim();
  if (!nonProd) return { kind: "memory", reason: "not production and no PREVIEW_BLOB_READ_WRITE_TOKEN (the production store is never used here)" };
  // Refuse a "preview" token that points at the same store as the production token.
  const a = blobStoreId(nonProd);
  if (nonProd === prodToken || (a && a === blobStoreId(prodToken))) return { kind: "memory", reason: "PREVIEW_BLOB_READ_WRITE_TOKEN points at the production store; refusing to use it" };
  return { kind: "vercel-blob", token: nonProd, scope: "non-production" };
}

let warned = false;
function store(): StoreConfig {
  const c = resolveStore();
  if (c.kind === "memory" && process.env.BLOB_READ_WRITE_TOKEN && process.env.VERCEL_ENV !== "production" && !warned) {
    warned = true;
    console.warn(`policy store: ${c.reason}; using memory`);
  }
  return c;
}

export function storeKind(): StoreKind {
  return store().kind;
}

const path = (key: string) => `asgpay-policies/${key}.json`;

export async function readJson<T>(key: string): Promise<Stored<T> | null> {
  const c = store();
  if (c.kind === "memory") {
    const v = mem.get(key);
    return v ? { value: JSON.parse(v) as T, etag: null } : null;
  }
  const r = await get(path(key), { access: "private", useCache: false, token: c.token });
  if (!r || r.statusCode !== 200) return null;
  const text = await new Response(r.stream).text();
  return { value: JSON.parse(text) as T, etag: r.blob.etag ?? null };
}

/** Write a JSON value. With `etag`, only writes if unchanged since read (optimistic concurrency). Returns false on conflict. */
export async function writeJson<T>(key: string, value: T, etag?: string | null): Promise<boolean> {
  const body = JSON.stringify(value);
  const c = store();
  if (c.kind === "memory") {
    mem.set(key, body);
    return true;
  }
  try {
    await put(path(key), body, {
      token: c.token,
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
      ...(etag ? { ifMatch: etag } : {}),
    });
    return true;
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError) return false;
    throw e;
  }
}

export async function deleteKey(key: string) {
  const c = store();
  if (c.kind === "memory") {
    mem.delete(key);
    return;
  }
  const { del } = await import("@vercel/blob");
  await del(path(key), { token: c.token });
}
