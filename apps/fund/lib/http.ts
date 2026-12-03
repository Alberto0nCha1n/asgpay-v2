import "server-only";
import { NextResponse } from "next/server";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store",
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...CORS, ...extra } });
}

export type CappedRead = { ok: true; text: string } | { ok: false; status: 413 | 400; error: string };

/**
 * Read a request body as text with a hard byte cap. Content-Length is only used to reject early; the stream itself
 * is counted, so chunked bodies or a lying Content-Length cannot get past the cap (security review L1).
 */
export async function readCappedText(req: Request, max: number): Promise<CappedRead> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > max) return { ok: false, status: 413, error: "Request too large." };
  if (!req.body) return { ok: true, text: "" };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413, error: "Request too large." };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "Could not read the request body." };
  }
  const buf = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(buf) };
  } catch {
    return { ok: false, status: 400, error: "Body must be UTF-8 JSON." };
  }
}

/** Read a JSON object body with a hard byte cap. Errors are generic (no parser details are echoed). */
export async function readJsonObject(req: Request, max: number): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const t = await readCappedText(req, max);
  if (!t.ok) return t;
  let b: unknown;
  try {
    b = JSON.parse(t.text);
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON body." };
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { ok: false, status: 400, error: "Body must be a JSON object." };
  return { ok: true, body: b as Record<string, unknown> };
}

export async function readBody(req: Request, max = 8192): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; res: Response }> {
  const r = await readJsonObject(req, max);
  return r.ok ? r : { ok: false, res: json({ error: r.error }, r.status) };
}

export function bearer(req: Request) {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m ? m[1] : null;
}
