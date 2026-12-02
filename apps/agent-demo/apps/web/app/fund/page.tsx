import { WertButton } from "./wert-button";

// Server component. SANDBOX ONLY (security review M2/L8): the environment is fixed on the server and never taken
// from the URL, and only the sandbox partner ID is read. The Wert API key is never sent to the browser.
const SESSION_ID = /^[A-Za-z0-9_-]{8,100}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const AMOUNT = /^\d{1,5}(\.\d{1,2})?$/;

export default async function FundPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const session = one("session");
  const sessionId = session && SESSION_ID.test(session) ? session : undefined;
  const address = one("address");
  const amount = one("amount");
  const pid = process.env.WERT_SANDBOX_PARTNER_ID?.trim();
  return (
    <main style={{ maxWidth: 560, margin: "64px auto", fontFamily: "system-ui", lineHeight: 1.5, padding: 16 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>Fund your agent · ASG Pay v2 demo</h1>
      <p>Card → crypto via the <b>Wert sandbox</b>, straight into the demo agent&apos;s test wallet. No real money.</p>
      {sessionId && pid ? (
        <>
          <p style={{ color: "#070" }}>Sandbox: Wert test token TT on Base Sepolia (the sandbox has no USDC on Base), test cards only, OTP 0000.</p>
          <WertButton partnerId={pid} sessionId={sessionId} />
        </>
      ) : (
        <p style={{ padding: 12, background: "#f4f4f5", borderRadius: 8 }}>
          Preview: ${amount && AMOUNT.test(amount) ? amount : "?"} (Wert sandbox test token) → <code>{address && ADDRESS.test(address) ? address : "agent wallet"}</code>.<br />
          Set <code>WERT_ENV=sandbox</code> with <code>WERT_SANDBOX_PARTNER_ID</code> and <code>WERT_SANDBOX_API_KEY</code> to open the Wert sandbox widget.
        </p>
      )}
    </main>
  );
}
