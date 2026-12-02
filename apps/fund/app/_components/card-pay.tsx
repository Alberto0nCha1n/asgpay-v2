"use client";
import { useState } from "react";

type Props = { address: string; network: string; asset: string; assetLabel: string; initialAmount: number | null; min: number; max: number; locked: boolean; configured: boolean; sandbox: boolean; mode: string | null };

export function CardPay({ address, network, asset, assetLabel, initialAmount, min, max, locked, configured, sandbox, mode }: Props) {
  const [amount, setAmount] = useState(initialAmount ? String(initialAmount) : "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: "info" | "error"; text: string } | null>(null);

  async function pay() {
    setBusy(true);
    setStatus(null);
    try {
      // Sessions are single-use and expire in 30 s, so create one per click.
      const res = await fetch("/api/wert/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toAddress: address, toAmount: amount, toToken: asset, toChain: network, ...(mode ? { mode } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      const { default: WertWidget } = await import("@wert-io/widget-initializer");
      if (sandbox && data.origin !== "https://sandbox.wert.io") throw new Error("Refusing to open a non-sandbox checkout on a sandbox link.");
      const widget = new WertWidget({
        partner_id: data.partnerId,
        session_id: data.sessionId,
        origin: data.origin,
        theme: "dark",
        listeners: {
          loaded: () => setStatus({ kind: "info", text: "Wert checkout opened." }),
          close: () => setStatus({ kind: "info", text: "Checkout closed." }),
          error: (e: unknown) => setStatus({ kind: "error", text: `Wert error: ${JSON.stringify(e)}` }),
          "payment-status": (e: { status?: string }) => setStatus({ kind: "info", text: `Payment status: ${e?.status ?? "updated"}` }),
        },
      } as never);
      widget.open();
    } catch (e) {
      setStatus({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {!locked && (
        <div className="row" style={{ borderTop: 0 }}>
          <span className="label">Amount (USD)</span>
          <input className="amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`${min}–${max}`} aria-label="Amount in USD" />
        </div>
      )}
      <button className="btn primary" type="button" onClick={pay} disabled={busy || !configured} data-testid="pay-card">
        {busy ? "Opening checkout…" : `💳 Pay with card${amount ? ` · $${amount}` : ""}`}
      </button>
      {!configured && <p className="note">Card payments are not configured on this deployment yet.</p>}
      <p className="note">
        Card checkout by Wert. {sandbox ? "Sandbox: Wert test assets on a testnet, no real money." : `The agent receives ${assetLabel}. Wert may ask for ID (KYC).`}
      </p>
      {status && (
        <p className={status.kind === "error" ? "err" : "note"} role="status" data-testid="pay-status">
          {status.text}
        </p>
      )}
    </div>
  );
}
