"use client";
import { useState } from "react";

// Always the Wert SANDBOX widget: this demo never opens production checkout.
export function WertButton({ partnerId, sessionId }: { partnerId: string; sessionId: string }) {
  const [status, setStatus] = useState("");
  return (
    <div>
      <button
        style={{ padding: "12px 20px", borderRadius: 10, background: "#111", color: "#fff", fontWeight: 600 }}
        onClick={async () => {
          const { default: WertWidget } = await import("@wert-io/widget-initializer");
          const w = new WertWidget({
            partner_id: partnerId,
            session_id: sessionId,
            origin: "https://sandbox.wert.io",
            listeners: { loaded: () => setStatus("Wert widget loaded"), close: () => setStatus("Closed") },
          } as any);
          w.open();
        }}
      >
        Open Wert on-ramp
      </button>
      <p>{status}</p>
    </div>
  );
}
