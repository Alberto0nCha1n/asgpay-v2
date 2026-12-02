import { NextResponse } from "next/server";
import { clientIp } from "@/lib/links";
import { ENFORCEMENT_NOTE, getPolicy, publicPolicy, removePolicy, updatePolicy } from "@/lib/policy";
import { rateLimit } from "@/lib/rate-limit";
import { bearer, CORS, json, readBody } from "@/lib/http";
import { MAX_BODY, oversizedPolicyField } from "@/lib/input-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const rl = rateLimit(`policy-read:${clientIp(req)}`, 60);
  if (!rl.ok) return json({ error: "Too many requests." }, 429, { "Retry-After": String(rl.retryAfter) });
  const r = await getPolicy(id);
  if (!r) return json({ error: "Policy not found." }, 404);
  return json({ policy: publicPolicy(r), enforcement: ENFORCEMENT_NOTE });
}

async function update(req: Request, { params }: Ctx) {
  const { id } = await params;
  const rl = rateLimit(`policy-write:${clientIp(req)}`, 20);
  if (!rl.ok) return json({ error: "Too many requests." }, 429, { "Retry-After": String(rl.retryAfter) });
  const b = await readBody(req, MAX_BODY.policy);
  if (!b.ok) return b.res;
  const tooLongField = oversizedPolicyField(b.body);
  if (tooLongField) return json({ error: `${tooLongField} is too long.` }, 400);
  const r = await updatePolicy(id, bearer(req), b.body);
  if (!r.ok) return json({ error: r.error }, r.status);
  return json({ policy: r.policy });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  const rl = rateLimit(`policy-write:${clientIp(req)}`, 20);
  if (!rl.ok) return json({ error: "Too many requests." }, 429, { "Retry-After": String(rl.retryAfter) });
  const r = await removePolicy(id, bearer(req));
  if (!r.ok) return json({ error: r.error }, r.status);
  return json({ deleted: true });
}

export { update as PUT, update as PATCH };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
