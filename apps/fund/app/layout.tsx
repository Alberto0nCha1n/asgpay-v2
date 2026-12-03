import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ASG Pay · Fund an agent",
  description: "Fund an AI agent's wallet in Bitcoin, USDC, ETH, SOL and more by crypto transfer, or USDC on Base by card (Wert). Set its spend policy.",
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
