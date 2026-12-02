import "server-only";
// Persistence for spend policies. Vercel Blob (private store) when BLOB_READ_WRITE_TOKEN is set,
// otherwise an in-memory map that is NOT persistent (lost on restart / not shared across instances).
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";

export type StoreKind = "vercel-blob" | "memory";
export type Stored<T> = { value: T; etag: string | null };

const mem = new Map<string, string>();

export function storeKind(): StoreKind {
  return process.env.BLOB_READ_WRITE_TOKEN ? "vercel-blob" : "memory";
}

const path = (key: string) => `asgpay-policies/${key}.json`;

export async function readJson<T>(key: string): Promise<Stored<T> | null> {
  if (storeKind() === "memory") {
    const v = mem.get(key);
    return v ? { value: JSON.parse(v) as T, etag: null } : null;
  }
  const r = await get(path(key), { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return null;
  const text = await new Response(r.stream).text();
  return { value: JSON.parse(text) as T, etag: r.blob.etag ?? null };
}

/** Write a JSON value. With `etag`, only writes if unchanged since read (optimistic concurrency). Returns false on conflict. */
export async function writeJson<T>(key: string, value: T, etag?: string | null): Promise<boolean> {
  const body = JSON.stringify(value);
  if (storeKind() === "memory") {
    mem.set(key, body);
    return true;
  }
  try {
    await put(path(key), body, {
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
  if (storeKind() === "memory") {
    mem.delete(key);
    return;
  }
  const { del } = await import("@vercel/blob");
  await del(path(key));
}
