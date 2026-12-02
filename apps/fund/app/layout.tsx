import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ASG Pay · Fund an agent",
  description: "Fund an AI agent's wallet in Bitcoin (direct BTC transfer; card coming soon) or in USDC, ETH, SOL and more by card (Wert) or crypto. Set its spend policy.",
  robots: { index: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0d12" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
