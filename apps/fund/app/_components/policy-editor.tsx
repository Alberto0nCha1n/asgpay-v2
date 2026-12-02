"use client";
import { useEffect, useState } from "react";
import { CopyButton } from "./copy-button";
import { NETWORKS } from "@/lib/assets";

type Policy = {
  id: string; agentName: string; maxPerTransactionUsd: number; dailyLimitUsd: number | null; weeklyLimitUsd: number | null; monthlyLimitUsd: number | null;
  allowedNetworks: string[]; allowedAssets: string[]; allowedRecipients: string[]; blockedRecipients: string[]; requireApprovalAboveUsd: number | null; version: number;
  wallets?: { network: string; address: string }[];
  spent?: { last24hUsd: number; last7dUsd: number; last30dUsd: number };
};
type Check = { decision: string; gates: { gate: string; pass: boolean; detail: string }[]; remainingUsd: Record<string, number> | null; recorded: boolean };

const ASSETS = [...new Set(NETWORKS.flatMap((n) => n.assets.map((a) => a.id)))];
const num = (s: string) => (s.trim() ? Number(s) : undefined);
const list = (s: string) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
const str = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

export function PolicyEditor({ base, initialId }: { base: string; initialId: string }) {
  const [agentName, setAgentName] = useState("");
  const [perTx, setPerTx] = useState("25");
  const [daily, setDaily] = useState("100");
  const [weekly, setWeekly] = useState("");
  const [monthly, setMonthly] = useState("");
  const [approval, setApproval] = useState("");
  const [networks, setNetworks] = useState<string[]>([]);
  const [assets, setAssets] = useState<string[]>([]);
  const [allowed, setAllowed] = useState("");
  const [blocked, setBlocked] = useState("");
  const [policyId, setPolicyId] = useState(initialId);
  const [ownerToken, setOwnerToken] = useState("");
  const [created, setCreated] = useState<{ ownerToken: string; agentToken: string; storage: string } | null>(null);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  // test a payment
  const [tAmount, setTAmount] = useState("10");
  const [tRecipient, setTRecipient] = useState("");
  const [tNetwork, setTNetwork] = useState("base");
  const [tAsset, setTAsset] = useState("USDC");
  const [check, setCheck] = useState<Check | null>(null);

  function fill(p: Policy) {
    setPolicy(p);
    setAgentName(p.agentName);
    setPerTx(str(p.maxPerTransactionUsd));
    setDaily(str(p.dailyLimitUsd));
    setWeekly(str(p.weeklyLimitUsd));
    setMonthly(str(p.monthlyLimitUsd));
    setApproval(str(p.requireApprovalAboveUsd));
    setNetworks(p.allowedNetworks);
    setAssets(p.allowedAssets);
    setAllowed(p.allowedRecipients.join("\n"));
    setBlocked(p.blockedRecipients.join("\n"));
  }

  async function load(id: string) {
    if (!id) return;
    setMsg(null);
    const r = await fetch(`/api/policies/${encodeURIComponent(id)}`);
    const d = await r.json();
    if (!r.ok) return setMsg({ kind: "err", text: d.error ?? "Could not load the policy." });
    fill(d.policy);
  }
  useEffect(() => {
    if (initialId) void load(initialId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const body = () => ({
    agentName,
    maxPerTransactionUsd: num(perTx),
    dailyLimitUsd: num(daily) ?? null,
    weeklyLimitUsd: num(weekly) ?? null,
    monthlyLimitUsd: num(monthly) ?? null,
    requireApprovalAboveUsd: num(approval) ?? null,
    allowedNetworks: networks,
    allowedAssets: assets,
    allowedRecipients: list(allowed),
    blockedRecipients: list(blocked),
  });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const editing = Boolean(policy && ownerToken);
      const r = await fetch(editing ? `/api/policies/${policy!.id}` : "/api/policies", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", ...(editing ? { Authorization: `Bearer ${ownerToken}` } : {}) },
        body: JSON.stringify(body()),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? `Request failed (${r.status})`);
      fill(d.policy);
      setPolicyId(d.policy.id);
      if (!editing) {
        setCreated({ ownerToken: d.ownerToken, agentToken: d.agentToken, storage: d.storage });
        setOwnerToken(d.ownerToken);
        history.replaceState(null, "", `/policy?id=${d.policy.id}`);
      }
      setMsg({ kind: "ok", text: editing ? `Saved (version ${d.policy.version}).` : "Policy created." });
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    if (!policy) return;
    setCheck(null);
    const r = await fetch(`/api/policies/${policy.id}/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountUsd: Number(tAmount), recipient: tRecipient || undefined, network: tNetwork, asset: tAsset }),
    });
    const d = await r.json();
    if (!r.ok) return setMsg({ kind: "err", text: d.error ?? "Check failed." });
    setCheck(d);
  }

  const toggle = (arr: string[], set: (v: string[]) => void, v: string) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const editingLocked = Boolean(policy) && !ownerToken;

  return (
    <>
      <div className="card">
        <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>{policy ? `Policy for ${policy.agentName}` : "New spend policy"}</h2>
        {!policy && (
          <div className="grid2" style={{ marginBottom: 6 }}>
            <label className="field" style={{ margin: 0 }}>
              <span className="label">Open an existing policy</span>
              <input className="mono" value={policyId} onChange={(e) => setPolicyId(e.target.value.trim())} placeholder="pol_…" />
            </label>
            <button type="button" className="btn ghost" style={{ alignSelf: "end" }} onClick={() => load(policyId)}>Open</button>
          </div>
        )}
        {policy && !created && (
          <label className="field">
            <span className="label">Owner token (to edit)</span>
            <input className="mono" type="password" value={ownerToken} onChange={(e) => setOwnerToken(e.target.value.trim())} placeholder="own_…" autoComplete="off" />
          </label>
        )}
        <form onSubmit={save} data-testid="policy-form">
          <fieldset disabled={editingLocked} style={{ border: 0, padding: 0, margin: 0 }}>
            <label className="field">
              <span className="label">Agent name</span>
              <input value={agentName} onChange={(e) => setAgentName(e.target.value)} placeholder="Research Agent" maxLength={64} required />
            </label>
            <div className="grid2">
              <label className="field"><span className="label">Max per payment (USD)</span><input inputMode="decimal" value={perTx} onChange={(e) => setPerTx(e.target.value)} required data-testid="per-tx" /></label>
              <label className="field"><span className="label">Ask me above (USD)</span><input inputMode="decimal" value={approval} onChange={(e) => setApproval(e.target.value)} placeholder="optional" data-testid="approval" /></label>
              <label className="field"><span className="label">Daily limit (USD)</span><input inputMode="decimal" value={daily} onChange={(e) => setDaily(e.target.value)} placeholder="optional" /></label>
              <label className="field"><span className="label">Weekly limit (USD)</span><input inputMode="decimal" value={weekly} onChange={(e) => setWeekly(e.target.value)} placeholder="optional" /></label>
              <label className="field"><span className="label">Monthly limit (USD)</span><input inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="optional" /></label>
            </div>
            <span className="label">Allowed networks <span className="muted">(none ticked = any)</span></span>
            <div className="checks">
              {NETWORKS.map((n) => (
                <label key={n.id} className="check"><input type="checkbox" checked={networks.includes(n.id)} onChange={() => toggle(networks, setNetworks, n.id)} /> {n.name}</label>
              ))}
            </div>
            <span className="label">Allowed coins <span className="muted">(none ticked = any)</span></span>
            <div className="checks">
              {ASSETS.map((a) => (
                <label key={a} className="check"><input type="checkbox" checked={assets.includes(a)} onChange={() => toggle(assets, setAssets, a)} /> {a}</label>
              ))}
            </div>
            <label className="field"><span className="label">Only pay these (addresses or merchant domains, one per line)</span><textarea rows={3} className="mono" value={allowed} onChange={(e) => setAllowed(e.target.value)} placeholder={"api.openai.com\n0x…"} /></label>
            <label className="field"><span className="label">Never pay these</span><textarea rows={2} className="mono" value={blocked} onChange={(e) => setBlocked(e.target.value)} placeholder="casino.example" /></label>
            <button className="btn primary" type="submit" disabled={busy} data-testid="policy-save">{busy ? "Saving…" : policy ? "Save changes" : "🛡️ Create spend policy"}</button>
          </fieldset>
        </form>
        {msg && <p className={msg.kind === "ok" ? "ok" : "err"} role="status" style={{ marginTop: 12 }} data-testid="policy-msg">{msg.text}</p>}
      </div>

      {created && policy && (
        <div className="card" data-testid="policy-tokens">
          <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>Save these now</h2>
          <p className="err" style={{ marginTop: 0 }}>The tokens are shown only once. Keep the owner token for yourself; give the agent token to your agent.</p>
          {[["Policy ID", policy.id], ["Owner token (edit / delete)", created.ownerToken], ["Agent token (record spends)", created.agentToken]].map(([k, v]) => (
            <div key={k} style={{ marginTop: 10 }}>
              <span className="label">{k}</span>
              <div className="addr mono" style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}><span>{v}</span><CopyButton value={v} /></div>
            </div>
          ))}
          <p className="note">Give your agent: <span className="mono">policyId</span>, the agent token, and the MCP server <span className="mono">{base}/api/mcp</span> (tool <span className="mono">check_payment</span>).</p>
        </div>
      )}

      {policy && (
        <div className="card" data-testid="policy-test">
          <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>Test a payment</h2>
          <p className="note" style={{ marginTop: 0 }}>Nothing is paid or recorded. {policy.spent ? `Spent so far: $${policy.spent.last24hUsd} (24h) · $${policy.spent.last7dUsd} (7d) · $${policy.spent.last30dUsd} (30d).` : ""}</p>
          <div className="grid2">
            <label className="field"><span className="label">Amount (USD)</span><input inputMode="decimal" value={tAmount} onChange={(e) => setTAmount(e.target.value)} data-testid="test-amount" /></label>
            <label className="field"><span className="label">Recipient</span><input className="mono" value={tRecipient} onChange={(e) => setTRecipient(e.target.value)} placeholder="api.example.com or 0x…" /></label>
            <label className="field"><span className="label">Network</span>
              <select value={tNetwork} onChange={(e) => { setTNetwork(e.target.value); const n = NETWORKS.find((x) => x.id === e.target.value)!; setTAsset(n.assets[0].id); }}>
                {NETWORKS.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </label>
            <label className="field"><span className="label">Coin</span>
              <select value={tAsset} onChange={(e) => setTAsset(e.target.value)}>
                {NETWORKS.find((n) => n.id === tNetwork)!.assets.map((a) => <option key={a.id} value={a.id}>{a.id}</option>)}
              </select>
            </label>
          </div>
          <button type="button" className="btn ghost" onClick={test} data-testid="test-check">Check this payment</button>
          {check && (
            <div style={{ marginTop: 12 }} data-testid="check-result">
              <p className={check.decision === "allow" ? "ok" : "err"} style={{ margin: "0 0 8px" }}>
                {check.decision === "allow" ? "✅ Allowed" : check.decision === "require_approval" ? "✋ Needs your approval" : "⛔ Denied"}
              </p>
              <ul className="steps" style={{ margin: 0 }}>
                {check.gates.map((g, i) => <li key={i}>{g.pass ? "✓" : "✗"} <b>{g.gate}</b>: {g.detail}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  );
}
