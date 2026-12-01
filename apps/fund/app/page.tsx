import QRCode from "qrcode";
import { CardPay } from "./_components/card-pay";
import { CopyButton } from "./_components/copy-button";
import { ConnectAgent } from "./_components/connect-agent";
import { CreateLink } from "./_components/create-link";
import { headers } from "next/headers";
import {
  BASE_USDC,
  eip681UsdcTransfer,
  isStellarAddress,
  parseChain,
  sanitizeAgentName,
  shortAddress,
  validateAmount,
  validateEvmAddress,
} from "@/lib/chains";
import { limits, wertConfig } from "@/lib/config";
import { sanitizeMemo } from "@/lib/links";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

let BASE = "";
function Shell({ children, sandbox }: { children: React.ReactNode; sandbox: boolean }) {
  return (
    <main className="wrap">
      <div className="top">
        <div className="brand">
          <span className="logo" aria-hidden /> ASG Pay
          <span className="pill">Base · USDC</span>
          {sandbox && <span className="pill warn">SANDBOX</span>}
        </div>
        <ConnectAgent base={BASE} />
      </div>
      {children}
      <footer>
        ASG Pay funding links · compatible with fund.asgcard.dev params · <a href="https://asgcard.dev">asgcard.dev</a>
      </footer>
    </main>
  );
}

function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <div className="card">
      <h1>{title}</h1>
      <div className="err" role="alert" data-testid="link-error">
        {message}
      </div>
      <p className="note">
        Example: <span className="mono">?agentName=My+Agent&amp;toAddress=0x…&amp;toAmount=50&amp;toToken=USDC&amp;toChain=Base</span>
      </p>
    </div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  BASE = process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const mode = one(sp.mode) === "sandbox" ? "sandbox" : null;
  const cfg = wertConfig(mode);
  const lim = limits();
  const sandbox = cfg.env === "sandbox";

  const agentName = sanitizeAgentName(one(sp.agentName));
  const rawAddress = one(sp.toAddress);
  const rawToken = (one(sp.toToken) ?? "USDC").trim().toUpperCase();
  const rawChain = one(sp.toChain) ?? one(sp.network) ?? one(sp.chain);
  const chain = parseChain(rawChain);

  // Drop-in compatibility: Stellar links keep working on fund.asgcard.dev.
  if (chain === "stellar" || (!rawChain && isStellarAddress(rawAddress))) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") qs.set(k, v);
    return (
      <Shell sandbox={sandbox}>
        <div className="card">
          <h1>Stellar wallet</h1>
          <p className="muted">This app funds Base wallets. Stellar (G…) wallets are funded on fund.asgcard.dev.</p>
          <a className="btn ghost" href={`https://fund.asgcard.dev/?${qs.toString()}`}>
            Continue on fund.asgcard.dev →
          </a>
        </div>
      </Shell>
    );
  }
  if (rawChain && !chain) return <Shell sandbox={sandbox}><ErrorCard title="Unsupported network" message={`"${rawChain.slice(0, 40)}" is not supported. Use toChain=Base.`} /></Shell>;
  if (rawToken !== "USDC") return <Shell sandbox={sandbox}><ErrorCard title="Unsupported token" message={`${rawToken.slice(0, 12)} is not supported on Base yet. Use toToken=USDC.`} /></Shell>;

  if (!rawAddress) {
    return (
      <Shell sandbox={sandbox}>
        <section className="card hero" id="video" data-testid="about">
          <p className="muted" style={{ margin: 0 }}>ASG Pay</p>
          <h1>The banking layer for autonomous agents</h1>
          <p className="muted">
            Wallets, virtual cards, spending policies and x402 payments for AI agents. Funding links let anyone top up an agent&apos;s wallet in USDC on Base.
          </p>
          <ol className="steps">
            <li><b>Connect</b> your agent via MCP or REST.</li>
            <li><b>Create</b> a funding link for its Base wallet.</li>
            <li><b>Share</b> it: anyone can pay by card (Wert) or send USDC on Base.</li>
          </ol>
          <div className="ctas">
            <ConnectAgent base={BASE} label="🤖 Connect your agent" className="btn primary" testId="connect-agent-cta" />
            <a className="btn ghost" href="https://pay.asgcard.dev" target="_blank" rel="noopener noreferrer">pay.asgcard.dev ↗</a>
          </div>
          <video className="video" controls playsInline preload="metadata" poster="/asgpay-demo-poster.jpg" data-testid="video">
            <source src="/asgpay-demo.mp4" type="video/mp4" />
            Your browser can&apos;t play this video. <a href="/asgpay-demo.mp4">Download it</a>.
          </video>
          <p className="note" style={{ textAlign: "center" }}>Watch the demo · 57s</p>
        </section>
        <div className="card">
          <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>Create a funding link</h2>
          <CreateLink min={lim.min} max={lim.max} />
        </div>
      </Shell>
    );
  }
  const addr = validateEvmAddress(rawAddress);
  if (!addr.ok) return <Shell sandbox={sandbox}><ErrorCard title="Invalid funding link" message={addr.error} /></Shell>;

  const rawAmount = one(sp.toAmount);
  const amt = rawAmount ? validateAmount(rawAmount, lim) : null;
  if (amt && !amt.ok) return <Shell sandbox={sandbox}><ErrorCard title="Invalid amount" message={amt.error} /></Shell>;
  const amount = amt?.ok ? amt.amount : null;
  const memo = sanitizeMemo(one(sp.memo));

  const uri = eip681UsdcTransfer(addr.address, amount);
  const qrSvg = sandbox ? "" : await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const basescan = `https://basescan.org/address/${addr.address}`;

  return (
    <Shell sandbox={sandbox}>
      <div className="card">
        <p className="muted" style={{ margin: 0 }}>Fund your agent</p>
        <h1 data-testid="agent-name">Add USDC to {agentName}&apos;s wallet</h1>
        <div style={{ marginTop: 14 }}>
          <div className="row">
            <span className="label">Agent</span>
            <span className="val">{agentName}</span>
          </div>
          <div className="row">
            <span className="label">Destination</span>
            <span className="val">
              <span className="mono" title={addr.address} data-testid="dest">{shortAddress(addr.address)}</span>
              <CopyButton value={addr.address} />
              <a className="mini" href={basescan} target="_blank" rel="noopener noreferrer">Basescan ↗</a>
            </span>
          </div>
          <div className="row">
            <span className="label">Network</span>
            <span className="val">Base{sandbox ? " (card: Base Sepolia sandbox)" : ""}</span>
          </div>
          <div className="row">
            <span className="label">Amount</span>
            <span className="val" data-testid="amount">{amount !== null ? `$${amount.toFixed(2)} USDC` : "Choose below"}</span>
          </div>
        </div>
        {memo && <div className="memo" data-testid="memo">📝 {memo}</div>}
        <p className="note" style={{ marginTop: 6 }}>New to ASG Pay? <a href="/#video" target="_blank" rel="noopener noreferrer">Watch the 57s video ↗</a></p>
        <p className="note">⚠️ Verify that {shortAddress(addr.address)} belongs to the agent you mean to fund. Anyone can create a link to any address.</p>
      </div>

      <div className="card">
        <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>Pay with card</h2>
        <CardPay address={addr.address} initialAmount={amount} min={lim.min} max={lim.max} locked={amount !== null} configured={cfg.configured} sandbox={sandbox} mode={mode} />
      </div>

      {sandbox ? (
      <div className="card" data-testid="sandbox-crypto">
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>Pay with crypto</h2>
        <p className="err" style={{ margin: "8px 0 0" }}>
          Sandbox link: this is a test wallet. Do not send real funds to it. Crypto transfers are disabled in sandbox mode.
        </p>
      </div>
      ) : (
      <div className="card">
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>Pay with crypto</h2>
        <p className="muted" style={{ margin: 0 }}>
          Send {amount !== null ? `${amount.toFixed(2)} ` : ""}USDC on <b>Base</b> only. Other networks or tokens may be lost.
        </p>
        <div className="qr" dangerouslySetInnerHTML={{ __html: qrSvg }} aria-label="QR code for a USDC transfer on Base" />
        <div className="addr mono" data-testid="full-address">{addr.address}</div>
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <CopyButton value={addr.address} label="Copy address" />
          <a className="mini" href={uri} data-testid="eip681">Open in wallet</a>
        </div>
        <p className="note">
          USDC contract on Base: <a className="mono" href={`https://basescan.org/token/${BASE_USDC}`} target="_blank" rel="noopener noreferrer">{shortAddress(BASE_USDC)}</a> (Circle). Chain ID 8453.
        </p>
      </div>
      )}
    </Shell>
  );
}
