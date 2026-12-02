import { NextResponse } from "next/server";
import { clientIp } from "@/lib/links";
import { checkPayment, ENFORCEMENT_NOTE } from "@/lib/policy";
import { rateLimit } from "@/lib/rate-limit";
import { bearer, CORS, json, readBody } from "@/lib/http";
import { MAX_BODY, oversizedPaymentField } from "@/lib/input-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ask the policy whether a payment may happen: decision = allow | deny | require_approval. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rl = rateLimit(`policy-check:${clientIp(req)}`, 60);
  if (!rl.ok) return json({ error: "Too many requests." }, 429, { "Retry-After": String(rl.retryAfter) });
  const b = await readBody(req, MAX_BODY.check);
  if (!b.ok) return b.res;
  const tooLongField = oversizedPaymentField(b.body);
  if (tooLongField) return json({ error: `${tooLongField} is too long.` }, 400);
  try {
    const r = await checkPayment(id, bearer(req), b.body);
    if (!r.ok) return json({ error: r.error }, r.status);
    const { ok: _ok, ...body } = r;
    return json({ ...body, enforcement: ENFORCEMENT_NOTE });
  } catch (e) {
    console.error("policy check failed", e instanceof Error ? e.message : e);
    // Fail-closed.
    return json({ decision: "deny", error: "Policy check failed. Fail-closed: do not pay." }, 500);
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
