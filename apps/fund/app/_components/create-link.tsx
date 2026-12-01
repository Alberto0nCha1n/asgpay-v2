"use client";
import { useState } from "react";
import { CopyButton } from "./copy-button";

type Link = { url: string; qrSvgUrl: string; toAddress: string; toAmount: number | null; verifyNote: string };

export function CreateLink({ min, max }: { min: number; max: number }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [link, setLink] = useState<Link | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setLink(null);
    try {
      const res = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentName: name, toAddress: address.trim(), toAmount: amount.trim() || undefined, toToken: "USDC", toChain: "Base" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setLink(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} data-testid="create-link">
      <label className="field">
        <span className="label">Agent name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Research Agent" maxLength={64} />
      </label>
      <label className="field">
        <span className="label">Base wallet address</span>
        <input className="mono" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="0x…" required spellCheck={false} autoCapitalize="off" autoComplete="off" />
      </label>
      <label className="field">
        <span className="label">Amount (USD, optional)</span>
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`${min}–${max}`} />
      </label>
      <button className="btn primary" type="submit" disabled={busy}>
        {busy ? "Creating…" : "Create funding link"}
      </button>
      {err && <p className="err" role="alert" data-testid="create-error" style={{ marginTop: 12 }}>{err}</p>}
      {link && (
        <div style={{ marginTop: 14 }} data-testid="create-result">
          <div className="addr mono">{link.url}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <CopyButton value={link.url} label="Copy link" />
            <a className="mini" href={link.url} target="_blank" rel="noopener noreferrer">Open ↗</a>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="qr" src={link.qrSvgUrl} alt="QR code of the funding link" />
          <p className="note">{link.verifyNote}</p>
        </div>
      )}
    </form>
  );
}
