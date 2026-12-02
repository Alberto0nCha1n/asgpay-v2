import type { Metadata } from "next";
import { headers } from "next/headers";
import { PolicyEditor } from "../_components/policy-editor";
import { ConnectAgent } from "../_components/connect-agent";
import { storeKind } from "@/lib/policy-store";
import { loadPolicyEngine } from "@/lib/policy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ASG Pay · Spend policy" };

export default async function PolicyPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const base = process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const storage = storeKind();
  const engineOk = Boolean(loadPolicyEngine());
  return (
    <main className="wrap">
      <div className="top">
        <a className="brand" href="/" style={{ color: "inherit", textDecoration: "none" }}>
          <span className="logo" aria-hidden /> ASG Pay
          <span className="pill">Spend policy</span>
        </a>
        <ConnectAgent base={base} />
      </div>
      <section className="card">
        <h1>🛡️ Set your agent&apos;s spend policy</h1>
        <p className="muted">
          Decide what your agent may spend: a cap per payment, daily, weekly and monthly limits, which networks and coins, who it may or may never pay, and when it must ask you first.
          Checks run on the fail-closed <span className="mono">PolicyEngine</span> from <span className="mono">@asgcard/pay</span>.
        </p>
        <p className="note" data-testid="enforcement-note">
          <span className="tag">How it&apos;s enforced</span> ASG Pay Fund doesn&apos;t move money itself. Your agent (or its ASG Pay wallet) asks this policy before every payment and pays only on <b>allow</b>. Money coming in through funding links is never limited.
        </p>
        {storage === "memory" && (
          <p className="err" data-testid="storage-warning">This deployment has no policy storage configured, so policies are kept in memory only and can disappear. Don&apos;t rely on them yet.</p>
        )}
        {!engineOk && <p className="err">The policy engine is unavailable on this deployment. Every check will be denied (fail-closed).</p>}
      </section>
      <PolicyEditor base={base} initialId={sp.id ?? ""} />
      <footer>ASG Pay spend policies · <a href="/">Funding links</a> · <a href="/agents.md">Agent guide</a></footer>
    </main>
  );
}
