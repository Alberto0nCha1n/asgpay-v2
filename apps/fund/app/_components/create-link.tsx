"use client";
import { useState } from "react";
import { CopyButton } from "./copy-button";
import { NETWORKS, type NetworkId } from "@/lib/assets";

type Link = { url: string; qrSvgUrl: string; toAddress: string; toAmount: number | null; toToken: string; toChain: string; cardAvailable: boolean; assetChoice: string; verifyNote: string };

const PLACEHOLDER: Record<string, string> = { evm: "0x…", bitcoin: "bc1q… / bc1p… / 1… / 3…", solana: "Solana address (base58)" };

export function CreateLink({ min, max, btcCardEnabled = false }: { min: number; max: number; btcCardEnabled?: boolean }) {
  const [name, setName] = useState("");
  const [network, setNetwork] = useState<NetworkId>("base");
  const [asset, setAsset] = useState("USDC");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [link, setLink] = useState<Link | null>(null);
  const net = NETWORKS.find((n) => n.id === network)!;
  const assetDef = net.assets.find((a) => a.id === asset);
  const cardSoon = asset === "BTC" && !btcCardEnabled;
  const minUsd = Math.max(min, !cardSoon && assetDef?.wertMinUsd ? assetDef.wertMinUsd : 0);

  function pickNetwork(id: NetworkId) {
    setNetwork(id);
    const n = NETWORKS.find((x) => x.id === id)!;
    setAsset(n.assets.some((a) => a.id === "USDC") ? "USDC" : n.assets[0].id);
    setLink(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setLink(null);
    try {
      const res = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentName: name, toAddress: address.trim(), toAmount: amount.trim() || undefined, toToken: asset, toChain: net.name }),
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
      <div className="field">
        <span className="label">Network</span>
        <div className="chips" role="radiogroup" aria-label="Network" data-testid="network-picker">
          {NETWORKS.map((n) => (
            <button key={n.id} type="button" role="radio" aria-checked={n.id === network} className={n.id === network ? "chip on" : n.id === "bitcoin" ? "chip btc" : "chip"} onClick={() => pickNetwork(n.id)}>
              {n.id === "bitcoin" ? "₿ " : ""}{n.name}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span className="label">Coin</span>
        <select value={asset} onChange={(e) => { setAsset(e.target.value); setLink(null); }} data-testid="asset-picker">
          {net.assets.map((a) => (
            <option key={a.id} value={a.id}>{a.id} · {a.name}</option>
          ))}
          <option value="ANY">Any coin on {net.name} (payer chooses)</option>
        </select>
      </label>
      <label className="field">
        <span className="label">{net.name} wallet address</span>
        <input className="mono" value={address} onChange={(e) => setAddress(e.target.value)} placeholder={PLACEHOLDER[net.addressKind]} required spellCheck={false} autoCapitalize="off" autoComplete="off" data-testid="address-input" />
      </label>
      <label className="field">
        <span className="label">Amount (USD, optional)</span>
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`${minUsd}–${max}`} />
      </label>
      {cardSoon && <p className="note" style={{ marginTop: -4 }} data-testid="btc-card-soon">Card checkout for BTC is coming soon. This link is funded by a direct BTC transfer (QR / BIP-21).</p>}
      {!cardSoon && assetDef?.wertMinUsd && <p className="note" style={{ marginTop: -4 }}>Card checkout for {asset} starts at ${assetDef.wertMinUsd} (Wert minimum).</p>}
      <button className="btn primary" type="submit" disabled={busy}>
        {busy ? "Creating…" : `Create ${asset === "ANY" ? net.name : asset} funding link`}
      </button>
      {err && <p className="err" role="alert" data-testid="create-error" style={{ marginTop: 12 }}>{err}</p>}
      {link && (
        <div style={{ marginTop: 14 }} data-testid="create-result">
          <p className="note" style={{ marginTop: 0 }}>
            {link.assetChoice === "payer" ? `Any coin on ${link.toChain}` : `${link.toToken} on ${link.toChain}`} · {link.cardAvailable ? "card checkout available" : link.toChain === "Bitcoin" && !btcCardEnabled ? "card checkout coming soon · fund with a direct BTC transfer" : "card checkout not available in this mode"}
          </p>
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
