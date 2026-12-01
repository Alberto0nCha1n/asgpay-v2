"use client";
import { useState } from "react";
import { ArrowUpRight, Banknote, Check, Copy, CreditCard, Layers, ShieldCheck, Terminal, Zap } from "lucide-react";

const BASE = "https://asgpay-v2-demo.vercel.app";
export const DEMO_PROMPTS = [
  { text: `Give my agent a $20 card with a $5 per-transaction limit, then pay this 402 API ${BASE}/api/paid/premium-data`, shows: "Issues a card, sets a real PolicyEngine limit, pays a $0.50 HTTP 402 (x402) API and returns the paid data." },
  { text: `Now pay ${BASE}/api/paid/expensive`, shows: "Blocked: $9 is over the $5 per-transaction limit. Fail-closed, no money moves." },
  { text: `Now pay ${BASE}/api/paid/solana-data`, shows: "Blocked: non-Base chain. ASG Pay v2 settles on Base only." },
  { text: "Fund my agent with $25", shows: "Returns a 'Fund this agent' link to ASG Pay Fund, pre-filled with the agent name, its Base wallet, the amount and USDC, plus a Wert sandbox test link." },
  { text: "What's my balance?", shows: "Card balance, spend, remaining budget and payment history." },
];

export function fillChat(text: string, focus = true) {
  const ta = document.querySelector("main textarea") as HTMLTextAreaElement | null;
  if (!ta) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setter?.call(ta, text);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  if (focus) ta.focus();
  return true;
}

const FEATURES = [
  { icon: CreditCard, title: "Virtual cards", text: "Debit cards on demand for every agent." },
  { icon: ShieldCheck, title: "Spending policies", text: "Per-tx & daily limits, allowlists. Agents never touch private keys." },
  { icon: Zap, title: "x402 payments", text: "HTTP 402 paywalls settle automatically." },
  { icon: Banknote, title: "One link to fund an agent", text: "An ASG Pay Fund link pre-filled with the agent name, Base wallet, amount and USDC. Pay by card via Wert or send USDC on Base." },
  { icon: Layers, title: "Settles on Base", text: "Base is the default network." },
];

export function DemoPanel() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <aside className="max-h-[34dvh] shrink-0 overflow-y-auto border-b border-white/10 bg-[#07080d] text-[13.5px] leading-relaxed text-zinc-300 lg:h-dvh lg:max-h-none lg:w-[480px] lg:border-r lg:border-b-0">
      {/* Hero */}
      <section className="relative overflow-hidden px-6 pt-7 pb-6">
        <div className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full bg-blue-600/35 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 top-10 h-56 w-56 rounded-full bg-violet-600/30 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/3 h-40 w-40 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> For autonomous AI agents · live demo
          </span>
          <h1 className="mt-3 text-[26px] font-extrabold leading-[1.1] tracking-tight text-white">
            ASG Pay — the banking layer for{" "}
            <span className="bg-gradient-to-r from-blue-400 via-violet-400 to-emerald-300 bg-clip-text text-transparent">autonomous agents</span>
          </h1>
          <p className="mt-2.5 text-[14.5px] text-zinc-400">
            Your agent can think. Now it can pay. Give any eve agent on Vercel a wallet, virtual cards, spending policies, x402 payments and a Wert fiat on-ramp, settling on Base.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="https://pay.asgcard.dev" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-500 to-violet-500 px-3.5 py-2 text-[13px] font-semibold text-white shadow-lg shadow-violet-900/40 hover:opacity-90">
              Get started at pay.asgcard.dev <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button type="button" onClick={() => copy("cli", "npx @asgpay/cli onboard")} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 font-mono text-[12.5px] text-zinc-200 hover:bg-white/10">
              <Terminal className="h-3.5 w-3.5" /> npx @asgpay/cli onboard {copied === "cli" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 opacity-60" />}
            </button>
          </div>
        </div>
      </section>

      <div className="space-y-7 px-6 pb-6">
        {/* Video */}
        <section>
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Watch the demo · 57s</h2>
          <video
            className="w-full rounded-xl border border-white/10 shadow-2xl shadow-blue-950/50"
            src="/asgpay-demo.mp4"
            poster="/asgpay-demo-poster.jpg"
            controls
            playsInline
            preload="metadata"
          />
        </section>

        {/* Try it */}
        <section>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Try it live</h2>
          <p className="mt-1 text-[12.5px] text-zinc-400">The next prompt is already in the chat box: just press send, five times. Or tap a step to load it.</p>
          <ol className="mt-3 space-y-2">
            {DEMO_PROMPTS.map((p, i) => (
              <li key={i} className="group relative rounded-xl border border-white/10 bg-white/[0.03] p-3 transition hover:border-violet-400/40 hover:bg-white/[0.06]">
                <button
                  type="button"
                  className="flex w-full items-start gap-2.5 text-left"
                  onClick={() => {
                    if (!fillChat(p.text)) void navigator.clipboard?.writeText(p.text);
                    setCopied(`p${i}`);
                    setTimeout(() => setCopied(null), 1500);
                  }}
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-violet-500 text-[11px] font-bold text-white">{i + 1}</span>
                  <span className="break-words text-[13px] font-medium text-zinc-100">{p.text}</span>
                </button>
                <div className="mt-1.5 flex items-center justify-between gap-2 pl-7 text-[12px] text-zinc-500">
                  <span>{p.shows}</span>
                  <button type="button" className="shrink-0 text-zinc-400 hover:text-white" onClick={() => copy(`c${i}`, p.text)}>
                    {copied === `p${i}` ? "Loaded ✓" : copied === `c${i}` ? "Copied ✓" : "Copy"}
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.07] p-2.5 text-[12px] text-amber-200/90">
            Demo mode: scripted model (send prompts as written). Cards and payments are simulated and labeled DEMO. The Wert sandbox uses a test token on Base Sepolia; production uses USDC on Base.
          </p>
        </section>

        {/* Features */}
        <section>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">What is ASG Pay</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {FEATURES.map(({ icon: Icon, title, text }, i) => (
              <div key={title} className={`rounded-xl border border-white/10 bg-white/[0.03] p-3 ${i === FEATURES.length - 1 ? "col-span-2" : ""}`}>
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500/25 to-violet-500/25 text-violet-300"><Icon className="h-4 w-4" /></div>
                <div className="mt-2 text-[13px] font-semibold text-white">{title}</div>
                <div className="mt-0.5 text-[12px] text-zinc-400">{text}</div>
              </div>
            ))}
          </div>
          <ul className="mt-3 space-y-1 text-[12.5px] text-zinc-400">
            <li>• TypeScript SDK <code className="rounded bg-white/10 px-1 text-zinc-200">npm i @asgcard/pay</code> with automatic chain routing and x402 auto-settle.</li>
            <li>• Native payment tools for Claude, GPT and Gemini.</li>
            <li>• Fiat rails via Stripe MPP (in Stripe&apos;s sandbox program since March) and Mastercard.</li>
          </ul>
        </section>

        {/* Links */}
        <section className="flex flex-wrap gap-2 text-[12.5px]">
          {[
            ["pay.asgcard.dev", "https://pay.asgcard.dev"],
            ["GitHub", "https://github.com/ASGCompute/ASGCompute-ows-agent-pay"],
            ["npm @asgcard/pay", "https://www.npmjs.com/package/@asgcard/pay"],
            ["@ASGCardx402", "https://x.com/ASGCardx402"],
          ].map(([label, href]) => (
            <a key={href} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-zinc-300 hover:border-white/25 hover:text-white">
              {label} <ArrowUpRight className="h-3 w-3" />
            </a>
          ))}
        </section>

        <footer className="rounded-xl border border-white/10 bg-gradient-to-br from-blue-950/40 to-violet-950/30 p-3.5 text-[12px] text-zinc-400">
          Built by <span className="font-semibold text-white">ASG Compute</span> at Vercel Build before dark, AWS re:Invent 2026. Also building GPU compute rails in LATAM — offtakers &amp; investors:{" "}
          <a className="font-medium text-violet-300 underline-offset-2 hover:underline" href="https://asgcompute.com" target="_blank" rel="noreferrer">asgcompute.com</a>
        </footer>
      </div>
    </aside>
  );
}
