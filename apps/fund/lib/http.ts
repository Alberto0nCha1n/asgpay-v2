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

export async function readBody(req: Request, max = 8192): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; res: Response }> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return { ok: false, res: json({ error: "Request too large." }, 413) };
  try {
    const b = await req.json();
    if (!b || typeof b !== "object" || Array.isArray(b)) return { ok: false, res: json({ error: "Body must be a JSON object." }, 400) };
    return { ok: true, body: b as Record<string, unknown> };
  } catch {
    return { ok: false, res: json({ error: "Invalid JSON body." }, 400) };
  }
}

export function bearer(req: Request) {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m ? m[1] : null;
}
