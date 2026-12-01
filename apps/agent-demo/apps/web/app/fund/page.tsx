import { WertButton } from "./wert-button";

// Server component: reads the PUBLIC partner id on the server. The Wert API key is never sent to the browser.
function partnerId(env: string) {
  return env === "sandbox" ? process.env.WERT_SANDBOX_PARTNER_ID ?? process.env.WERT_PARTNER_ID : process.env.WERT_PARTNER_ID;
}

export default async function FundPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const env = sp.env ?? "preview";
  const pid = partnerId(env);
  return (
    <main style={{ maxWidth: 560, margin: "64px auto", fontFamily: "system-ui", lineHeight: 1.5, padding: 16 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>Fund your agent · ASG Pay v2</h1>
      <p>Fiat → <b>USDC on Base</b> via Wert, straight into the agent's wallet.</p>
      {sp.session && pid ? (
        <>
          <p style={{ color: env === "production" ? "#b00" : "#070" }}>
            {env === "production" ? "⚠️ PRODUCTION: completing this charges a real card." : "Sandbox: Wert test token TT on Base Sepolia (sandbox has no USDC on Base), test cards only, OTP 0000. Production = USDC on Base."}
          </p>
          <WertButton partnerId={pid} sessionId={sp.session} sandbox={env === "sandbox"} />
        </>
      ) : (
        <p style={{ padding: 12, background: "#f4f4f5", borderRadius: 8 }}>
          Preview: ${sp.amount ?? "?"} USDC on Base → <code>{sp.address ?? "agent wallet"}</code>.<br />
          Set <code>WERT_ENV=sandbox</code> (sandbox creds) or <code>WERT_ENV=production</code> + <code>WERT_DESTINATION_ADDRESS</code> to open the live Wert widget.
        </p>
      )}
    </main>
  );
}
