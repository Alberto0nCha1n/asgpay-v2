// Wert on-ramp for the demo: SANDBOX ONLY (security review M2).
// Reads only WERT_ENV, WERT_SANDBOX_API_KEY (and the page reads WERT_SANDBOX_PARTNER_ID). The production
// WERT_API_KEY / WERT_PARTNER_ID are never read, and the only host ever called is partner-sandbox.wert.io.
// Kept free of eve imports so it can be unit-tested.

export const WERT_SANDBOX_SESSION_URL = "https://partner-sandbox.wert.io/api/external/hpp/create-session";

type Env = Record<string, string | undefined>;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export async function wertSandboxOnramp(opts: { amountUsd: number; walletAddress: string; appUrl: string; env?: Env; fetchImpl?: Fetch; signal?: AbortSignal }) {
  const env = opts.env ?? process.env;
  const doFetch: Fetch = opts.fetchImpl ?? ((u, i) => fetch(u, i));
  const mode: "preview" | "sandbox" = env.WERT_ENV === "sandbox" ? "sandbox" : "preview";
  const session = {
    flow_type: "simple_full_restrict",
    wallet_address: opts.walletAddress,
    currency: "USD",
    commodity: "TT", // Wert sandbox has no USDC on Base: test token on Base Sepolia
    network: "base_sepolia",
    currency_amount: opts.amountUsd,
  };
  const apiKey = env.WERT_SANDBOX_API_KEY?.trim();
  if (mode === "preview" || !apiKey) {
    return {
      provider: "Wert",
      mode: mode === "preview" ? "PREVIEW (no Wert API call)" : "PREVIEW (Wert sandbox not configured: set WERT_SANDBOX_API_KEY and WERT_SANDBOX_PARTNER_ID)",
      onramp: { asset: "TT (Wert sandbox test token)", network: session.network, to: session.wallet_address, amountUsd: opts.amountUsd },
      widgetLink: `${opts.appUrl}/fund?preview=1&amount=${opts.amountUsd}&address=${session.wallet_address}`,
    };
  }
  let res: Response;
  try {
    res = await doFetch(WERT_SANDBOX_SESSION_URL, {
      method: "POST",
      headers: { "X-Api-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(session),
      signal: opts.signal,
    });
  } catch {
    return { provider: "Wert", mode: "SANDBOX", error: "Could not reach the Wert sandbox. Try again later." };
  }
  const data = (await res.json().catch(() => ({}))) as { sessionId?: string };
  if (!res.ok || !data.sessionId) {
    console.warn("wert sandbox create-session failed", res.status);
    return { provider: "Wert", mode: "SANDBOX", error: "Could not create a Wert sandbox session. Try again later." };
  }
  return {
    provider: "Wert",
    mode: "SANDBOX (test card, OTP 0000; no real money)",
    onramp: { asset: session.commodity, network: session.network, to: session.wallet_address, amountUsd: opts.amountUsd },
    widgetLink: `${opts.appUrl}/fund?session=${encodeURIComponent(data.sessionId)}`,
  };
}
