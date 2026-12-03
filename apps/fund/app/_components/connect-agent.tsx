"use client";
import { useEffect, useState } from "react";
import { CopyButton } from "./copy-button";

type Tab = "mcp" | "rest" | "sdk" | "policy" | "prompt";

function Code({ text }: { text: string }) {
  return (
    <div style={{ position: "relative" }}>
      <pre className="code">{text}</pre>
      <div style={{ position: "absolute", top: 8, right: 8 }}>
        <CopyButton value={text} />
      </div>
    </div>
  );
}

export function ConnectAgent({ base, label = "🤖 Connect your agent", className = "mini connect", testId = "connect-agent" }: { base: string; label?: string; className?: string; testId?: string }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("mcp");
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const mcpJson = JSON.stringify({ mcpServers: { "asgpay-fund": { url: `${base}/api/mcp` } } }, null, 2);
  const curl = `curl -s -X POST ${base}/api/links \\
  -H 'content-type: application/json' \\
  -d '{"agentName":"Research Agent","toAddress":"bc1qYourBitcoinAddress","toAmount":50,"toToken":"BTC","toChain":"Bitcoin"}'`;
  const policyCurl = `# 1. Create a spend policy (save ownerToken + agentToken; shown once)
curl -s -X POST ${base}/api/policies -H 'content-type: application/json' \\
  -d '{"agentName":"Research Agent","maxPerTransactionUsd":25,"dailyLimitUsd":100,"allowedNetworks":["base","bitcoin"],"requireApprovalAboveUsd":20}'

# 2. Before each payment: pay only if "decision" is "allow"
curl -s -X POST ${base}/api/policies/<policyId>/check -H 'content-type: application/json' \\
  -H 'authorization: Bearer <agentToken>' \\
  -d '{"amountUsd":5,"recipient":"api.example.com","network":"base","asset":"USDC","record":true}'`;
  const js = `const res = await fetch("${base}/api/links", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ agentName: "Research Agent", toAddress: wallet, toAmount: 25, toToken: "USDC", toChain: "Base" }), // or toToken: "BTC", toChain: "Bitcoin"
});
const { url, qrSvgUrl } = await res.json(); // share url with the payer`;
  const prompt = `To get funded, call POST ${base}/api/links with {"agentName": <your name>, "toAddress": <your wallet>, "toChain": <Base | Bitcoin | Ethereum | Arbitrum | Polygon | Solana>, "toToken": <BTC | USDC | ETH | USDT | POL | SOL>, "toAmount": <USD amount, optional>} (or use the MCP tool create_funding_link at ${base}/api/mcp). Before spending, call check_payment (MCP) or POST ${base}/api/policies/<policyId>/check and only pay on "allow". Share the returned "url" with the human or agent who will pay you. Never change the address in a link someone else gave you. Docs: ${base}/agents.md`;

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} data-testid={testId}>
        {label}
      </button>
      {open && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label="Connect your agent" onClick={() => setOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} data-testid="connect-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h2 style={{ fontSize: 18, margin: 0 }}>Connect your agent</h2>
              <button type="button" className="mini" onClick={() => setOpen(false)} aria-label="Close">✕</button>
            </div>
            <p className="muted" style={{ marginTop: 0 }}>Any agent can create a funding link for its wallet, in Bitcoin or in USDC, ETH, USDT, POL or SOL on Base, Ethereum, Arbitrum, Polygon or Solana, and share it with a human or another agent. No API key needed. Bitcoin is funded by a direct BTC transfer (QR / BIP-21) for now; card checkout for BTC is coming soon. Card checkout (Wert) is available for USDC on Base; every coin can be paid by a direct crypto transfer.</p>
            <div className="tabbar" role="tablist">
              {(["mcp", "rest", "sdk", "policy", "prompt"] as Tab[]).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "tab on" : "tab"} onClick={() => setTab(t)} type="button">
                  {{ mcp: "MCP", rest: "REST", sdk: "JS / SDK", policy: "Spend policy", prompt: "Prompt" }[t]}
                </button>
              ))}
            </div>
            {tab === "mcp" && (
              <div>
                <p className="note">Streamable HTTP MCP server. Tools: <span className="mono">create_funding_link</span>, <span className="mono">list_supported_assets</span>, <span className="mono">create_spend_policy</span>, <span className="mono">get_spend_policy</span>, <span className="mono">update_spend_policy</span>, <span className="mono">check_payment</span>.</p>
                <Code text={`${base}/api/mcp`} />
                <p className="note">Client config (Cursor, Claude, etc.):</p>
                <Code text={mcpJson} />
              </div>
            )}
            {tab === "rest" && (
              <div>
                <Code text={curl} />
                <p className="note">
                  GET works too: <span className="mono">{base}/api/links?agentName=…&amp;toAddress=…&amp;toChain=Solana&amp;toToken=SOL</span>. Networks: <a href="/api/assets">/api/assets</a> · Spec: <a href="/openapi.json">/openapi.json</a> · Guide: <a href="/agents.md">/agents.md</a>
                </p>
              </div>
            )}
            {tab === "sdk" && (
              <div>
                <p className="note">
                  There is no SDK helper for these links yet (<span className="mono">@asgcard/fund</span>&apos;s <span className="mono">generateFundLink</span> makes Stellar links for fund.asgcard.dev). Use plain fetch:
                </p>
                <Code text={js} />
              </div>
            )}
            {tab === "policy" && (
              <div>
                <p className="note">Set limits once, then ask before every payment. Or use the <a href="/policy">Spend policy page</a>.</p>
                <Code text={policyCurl} />
                <p className="note">ASG Pay Fund doesn&apos;t move money: the policy is enforced by the agent or wallet calling <span className="mono">check</span> and paying only on <b>allow</b>.</p>
              </div>
            )}
            {tab === "prompt" && (
              <div>
                <p className="note">Paste into any agent&apos;s instructions:</p>
                <Code text={prompt} />
              </div>
            )}
            <p className="note">Links are stateless and only send funds to the address in the link. Payers should always verify the address.</p>
          </div>
        </div>
      )}
    </>
  );
}
