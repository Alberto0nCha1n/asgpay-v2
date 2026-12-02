import { NextResponse } from "next/server";
import { clientIp } from "@/lib/links";
import { createPolicy, ENFORCEMENT_NOTE } from "@/lib/policy";
import { rateLimit } from "@/lib/rate-limit";
import { CORS, json, readBody } from "@/lib/http";
import { MAX_BODY, oversizedPolicyField } from "@/lib/input-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Create a spend policy for an agent. Returns the owner token (manage) and agent token (record spends) once. */
export async function POST(req: Request) {
  const rl = rateLimit(`policy-create:${clientIp(req)}`, 10);
  if (!rl.ok) return json({ error: "Too many requests. Try again shortly." }, 429, { "Retry-After": String(rl.retryAfter) });
  const b = await readBody(req, MAX_BODY.policy);
  if (!b.ok) return b.res;
  const tooLongField = oversizedPolicyField(b.body);
  if (tooLongField) return json({ error: `${tooLongField} is too long.` }, 400);
  try {
    const r = await createPolicy(b.body);
    if (!r.ok) return json({ error: r.error }, 400);
    return json({
      policyId: r.policy.id,
      policy: r.policy,
      ownerToken: r.ownerToken,
      agentToken: r.agentToken,
      storage: r.storage,
      tokensNote: "Save both tokens now: they are shown only once. ownerToken changes or deletes the policy; agentToken lets the agent record spends. Treat both as secrets.",
      enforcement: ENFORCEMENT_NOTE,
    }, 201);
  } catch (e) {
    console.error("policy create failed", e instanceof Error ? e.message : e);
    return json({ error: "Could not save the policy." }, 500);
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
