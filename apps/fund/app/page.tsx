import QRCode from "qrcode";
import { CardPay } from "./_components/card-pay";
import { CopyButton } from "./_components/copy-button";
import { ConnectAgent } from "./_components/connect-agent";
import { CreateLink } from "./_components/create-link";
import { headers } from "next/headers";
import { paymentUri, sanitizeAgentName, shortAddress, validateAmount } from "@/lib/chains";
import { NETWORKS, getAsset, getNetwork } from "@/lib/assets";
import { assetLimits, btcCardComingSoon, cardOffered, limits, wertBtcEnabled, wertConfig } from "@/lib/config";
import { resolveTarget, sanitizeMemo } from "@/lib/links";
import { brandTerm, hasLink, UNVERIFIED_NOTE } from "@/lib/labels";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

function Shell({ children, sandbox, base }: { children: React.ReactNode; sandbox: boolean; base: string }) {
  return (
    <main className="wrap">
      <div className="top">
        <div className="brand">
          <span className="logo" aria-hidden /> ASG Pay
          <span className="pill">Multichain · BTC</span>
          {sandbox && <span className="pill warn">SANDBOX</span>}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <a className="mini connect" href="/policy" data-testid="policy-nav">🛡️ Spend policy</a>
          <ConnectAgent base={base} />
        </div>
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
        Example: <span className="mono">?agentName=My+Agent&amp;toAddress=bc1q…&amp;toAmount=50&amp;toToken=BTC&amp;toChain=Bitcoin</span>
      </p>
    </div>
  );
}

const fmtAmount = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  // Per request (no module-level state shared between concurrent requests, L4).
  const base = process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const mode = one(sp.mode) === "sandbox" ? "sandbox" : null;
  const cfg = wertConfig(mode);
  const lim = limits();
  const sandbox = cfg.env === "sandbox";

  // agentName / memo are set by whoever created the link and are unverified. Labels that look like ASG Pay /
  // partner branding or contain links are hidden on the page (and refused when creating links), M4.
  const rawName = sanitizeAgentName(one(sp.agentName));
  const nameFlagged = Boolean(brandTerm(rawName) || hasLink(rawName));
  const agentName = nameFlagged ? "an unnamed agent" : rawName;
  const rawAddress = one(sp.toAddress);
  const rawToken = one(sp.toToken) ?? "";
  const rawChain = one(sp.toChain) ?? one(sp.network) ?? one(sp.chain) ?? "";

  if (!rawAddress && !rawChain) {
    return (
      <Shell sandbox={sandbox} base={base}>
        <section className="card hero" id="video" data-testid="about">
          <p className="muted" style={{ margin: 0 }}>ASG Pay</p>
          <h1>The banking layer for autonomous agents</h1>
          <p className="muted">
            Wallets, virtual cards, spending policies and x402 payments for AI agents. Funding links let anyone top up an agent&apos;s wallet in <b>Bitcoin</b>, USDC, ETH, SOL and more, on the network the agent uses.
          </p>
          <div className="chips" data-testid="network-chips" aria-label="Supported networks">
            {NETWORKS.map((n) => (
              <span key={n.id} className={n.id === "bitcoin" ? "chip btc" : "chip"}>
                {n.id === "bitcoin" ? "₿ " : ""}{n.name} <span className="muted">{n.assets.map((a) => a.id).join(" · ")}</span>
              </span>
            ))}
          </div>
          <ol className="steps">
            <li><b>Connect</b> your agent via MCP or REST.</li>
            <li><b>Create</b> a funding link: pick the network and the coin.</li>
            <li><b>Share</b> it: anyone can send crypto directly; USDC on Base can also be paid by card (Wert). Bitcoin is funded by a direct BTC transfer for now (card checkout coming soon).</li>
            <li><b>Guard</b> it: set a <a href="/policy">spend policy</a> for what the agent may spend.</li>
          </ol>
          <div className="ctas">
            <ConnectAgent base={base} label="🤖 Connect your agent" className="btn primary" testId="connect-agent-cta" />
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
          <CreateLink min={lim.min} max={lim.max} btcCardEnabled={wertBtcEnabled()} />
        </div>
      </Shell>
    );
  }

  const resolved = resolveTarget({ toAddress: rawAddress ?? "", toToken: rawToken, toChain: rawChain });
  if (!resolved.ok && resolved.stellar) {
    // Drop-in compatibility: Stellar links keep working on fund.asgcard.dev.
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") qs.set(k, v);
    return (
      <Shell sandbox={sandbox} base={base}>
        <div className="card">
          <h1>Stellar wallet</h1>
          <p className="muted">Stellar (G…) wallets are funded on fund.asgcard.dev.</p>
          <a className="btn ghost" href={`https://fund.asgcard.dev/?${qs.toString()}`}>
            Continue on fund.asgcard.dev →
          </a>
        </div>
      </Shell>
    );
  }
  if (!resolved.ok) return <Shell sandbox={sandbox} base={base}><ErrorCard title="Invalid funding link" message={resolved.error} /></Shell>;

  const { network, asset, address, assetFixed } = resolved.target;
  const net = getNetwork(network);
  const assetDef = getAsset(network, asset)!;
  const aLim = assetLimits(assetDef);
  const rawAmount = one(sp.toAmount);
  const amt = rawAmount ? validateAmount(rawAmount, aLim) : null;
  if (amt && !amt.ok) return <Shell sandbox={sandbox} base={base}><ErrorCard title="Invalid amount" message={amt.error} /></Shell>;
  const amount = amt?.ok ? amt.amount : null;
  const rawMemo = sanitizeMemo(one(sp.memo));
  const memoFlagged = Boolean(rawMemo && (brandTerm(rawMemo) || hasLink(rawMemo)));
  const memo = memoFlagged ? "" : rawMemo;

  // Stablecoins: the USD amount is the token amount. Volatile coins: no price oracle here, so the payer picks the amount.
  const uriAmount = assetDef.stable ? amount : null;
  const uri = paymentUri({ kind: net.addressKind, chainId: net.chainId, to: address, contract: assetDef.contract, decimals: assetDef.decimals, amount: uriAmount });
  const qrSvg = sandbox ? "" : await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const explorer = net.explorerAddress(address);
  const switchHref = (assetId: string) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "toToken" && k !== "pay") q.set(k, v);
    q.set("pay", assetId);
    return `/?${q.toString()}`;
  };
  // When the link lets the payer choose (no toToken), ?pay=<asset> selects one.
  const chosen = !assetFixed && one(sp.pay) ? getAsset(network, one(sp.pay)!) : null;
  const shown = chosen ?? assetDef;
  const shownCard = chosen ? cardOffered(network, chosen.id, cfg.env) : cardOffered(network, asset, cfg.env);
  const shownUri = chosen
    ? paymentUri({ kind: net.addressKind, chainId: net.chainId, to: address, contract: chosen.contract, decimals: chosen.decimals, amount: chosen.stable ? amount : null })
    : uri;
  const shownQr = chosen && !sandbox ? await QRCode.toString(shownUri, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) : qrSvg;
  const shownLim = assetLimits(shown);
  const amountBelowCardMin = amount !== null && amount < shownLim.min;

  return (
    <Shell sandbox={sandbox} base={base}>
      <div className="card">
        <p className="muted" style={{ margin: 0 }}>Fund your agent</p>
        <h1 data-testid="agent-name">Add {shown.id} to {agentName}&apos;s wallet</h1>
        <div style={{ marginTop: 14 }}>
          <div className="row">
            <span className="label">Agent <span className="pill" title={UNVERIFIED_NOTE}>unverified</span></span>
            <span className="val" data-testid="agent-label">{nameFlagged ? "Name hidden" : agentName}</span>
          </div>
          <div className="row">
            <span className="label">Destination</span>
            <span className="val">
              <span className="mono" title={address} data-testid="dest">{shortAddress(address)}</span>
              <CopyButton value={address} />
              <a className="mini" href={explorer} target="_blank" rel="noopener noreferrer">Explorer ↗</a>
            </span>
          </div>
          <div className="row">
            <span className="label">Network</span>
            <span className="val" data-testid="network">{net.id === "bitcoin" ? "₿ " : ""}{net.name}{sandbox ? (net.sandboxLabel ? ` (test: ${net.sandboxLabel})` : "") : ""}</span>
          </div>
          <div className="row">
            <span className="label">Asset</span>
            <span className="val" data-testid="asset">{shown.name} ({shown.id})</span>
          </div>
          <div className="row">
            <span className="label">Amount</span>
            <span className="val" data-testid="amount">{amount !== null ? (shown.stable ? `$${amount.toFixed(2)} ${shown.id}` : `$${amount.toFixed(2)} worth of ${shown.id}`) : "Choose below"}</span>
          </div>
        </div>
        {!assetFixed && (
          <div style={{ marginTop: 10 }}>
            <p className="note" style={{ margin: "0 0 6px" }}>Pay in any coin {agentName} accepts on {net.name}:</p>
            <div className="chips" data-testid="asset-switch">
              {net.assets.map((a) => (
                <a key={a.id} className={a.id === shown.id ? "chip on" : "chip"} href={switchHref(a.id)}>{a.id}</a>
              ))}
            </div>
          </div>
        )}
        {memo && <div className="memo" data-testid="memo">📝 <span className="muted">Note from the link creator (unverified):</span> {memo}</div>}
        {(nameFlagged || memoFlagged) && (
          <p className="err" data-testid="label-flagged">
            This link&apos;s {nameFlagged && memoFlagged ? "name and note were" : nameFlagged ? "name was" : "note was"} hidden because {nameFlagged && memoFlagged ? "they" : "it"} mentioned ASG Pay or a partner brand, or contained a link. ASG Pay did not create this request. Be careful.
          </p>
        )}
        <p className="note" data-testid="unverified-note">{UNVERIFIED_NOTE}</p>
        <p className="note" style={{ marginTop: 6 }}>New to ASG Pay? <a href="/#video" target="_blank" rel="noopener noreferrer">Watch the 57s video ↗</a></p>
        <p className="note">⚠️ Verify that {shortAddress(address)} belongs to the agent you mean to fund. Anyone can create a link to any address.</p>
      </div>

      <div className="card">
        <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>Pay with card</h2>
        {shownCard ? (
          amountBelowCardMin ? (
            <p className="err" data-testid="card-min">Card checkout for {shown.id} starts at ${shownLim.min}. Use a crypto transfer or ask for a larger amount.</p>
          ) : (
            <CardPay address={address} network={net.id} asset={shown.id} assetLabel={`${shown.id} on ${net.name}`} initialAmount={amount} min={shownLim.min} max={shownLim.max} locked={amount !== null} configured={cfg.configured} sandbox={sandbox} mode={mode} />
          )
        ) : btcCardComingSoon(net.id, shown.id) ? (
          <p className="note" data-testid="card-coming-soon">
            Card checkout for Bitcoin is coming soon. For now, fund this wallet with a direct BTC transfer (QR or BIP-21 link) below.
          </p>
        ) : (
          <p className="note" data-testid="card-unavailable">
            {sandbox
              ? `Wert's sandbox has no ${shown.id} on ${net.name}, so there is no test card checkout here.`
              : `Card checkout isn't available for ${shown.id} on ${net.name}. Use a crypto transfer below.`}
          </p>
        )}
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
        <p className="muted" style={{ margin: 0 }} data-testid="crypto-instructions">
          Send {shown.stable && amount !== null ? `${amount.toFixed(2)} ` : ""}{shown.id} on <b>{net.name}</b> only. Other networks or coins may be lost.
          {!shown.stable && amount !== null ? ` Send about $${fmtAmount(amount)} worth at the current price; your wallet shows the conversion.` : ""}
        </p>
        <div className="qr" dangerouslySetInnerHTML={{ __html: shownQr }} aria-label={`QR code for a ${shown.id} transfer on ${net.name}`} />
        <div className="addr mono" data-testid="full-address">{address}</div>
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <CopyButton value={address} label="Copy address" />
          <a className="mini" href={shownUri} data-testid="wallet-uri">Open in wallet</a>
        </div>
        <p className="note">
          {shown.contract ? (
            <>
              {shown.id} {net.addressKind === "solana" ? "mint" : "contract"} on {net.name}:{" "}
              <a className="mono" href={net.explorerToken?.(shown.contract) ?? explorer} target="_blank" rel="noopener noreferrer">{shortAddress(shown.contract)}</a>
              {net.chainId ? ` · Chain ID ${net.chainId}` : ""}
            </>
          ) : (
            <>Native {shown.id} on {net.name}{net.chainId ? ` · Chain ID ${net.chainId}` : ""}{net.id === "bitcoin" ? " · BIP-21 link" : ""}</>
          )}
        </p>
      </div>
      )}
    </Shell>
  );
}
