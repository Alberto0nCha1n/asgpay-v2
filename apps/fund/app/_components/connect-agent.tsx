"use client";
import { useEffect, useState } from "react";
import { CopyButton } from "./copy-button";

type Tab = "mcp" | "rest" | "sdk" | "prompt";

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
  -d '{"agentName":"Research Agent","toAddress":"0xYourBaseWallet","toAmount":25,"toToken":"USDC","toChain":"Base"}'`;
  const js = `const res = await fetch("${base}/api/links", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ agentName: "Research Agent", toAddress: wallet, toAmount: 25, toToken: "USDC", toChain: "Base" }),
});
const { url, qrSvgUrl } = await res.json(); // share url with the payer`;
  const prompt = `To get funded in USDC on Base, call POST ${base}/api/links with {"agentName": <your name>, "toAddress": <your Base wallet 0x…>, "toAmount": <USD amount, optional>} (or use the MCP tool create_funding_link at ${base}/api/mcp). Share the returned "url" with the human or agent who will pay you. Never change the address in a link someone else gave you. Docs: ${base}/agents.md`;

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
            <p className="muted" style={{ marginTop: 0 }}>Any agent can create a funding link for its Base wallet and share it with a human or another agent. No API key needed.</p>
            <div className="tabbar" role="tablist">
              {(["mcp", "rest", "sdk", "prompt"] as Tab[]).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "tab on" : "tab"} onClick={() => setTab(t)} type="button">
                  {{ mcp: "MCP", rest: "REST", sdk: "JS / SDK", prompt: "Prompt" }[t]}
                </button>
              ))}
            </div>
            {tab === "mcp" && (
              <div>
                <p className="note">Streamable HTTP MCP server with one tool: <span className="mono">create_funding_link</span>.</p>
                <Code text={`${base}/api/mcp`} />
                <p className="note">Client config (Cursor, Claude, etc.):</p>
                <Code text={mcpJson} />
              </div>
            )}
            {tab === "rest" && (
              <div>
                <Code text={curl} />
                <p className="note">
                  GET works too: <span className="mono">{base}/api/links?agentName=…&amp;toAddress=0x…&amp;toAmount=25</span>. Spec: <a href="/openapi.json">/openapi.json</a> · Guide: <a href="/agents.md">/agents.md</a>
                </p>
              </div>
            )}
            {tab === "sdk" && (
              <div>
                <p className="note">
                  There is no SDK helper for Base links yet (<span className="mono">@asgcard/fund</span>&apos;s <span className="mono">generateFundLink</span> makes Stellar links for fund.asgcard.dev). Use plain fetch:
                </p>
                <Code text={js} />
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
