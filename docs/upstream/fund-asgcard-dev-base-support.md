# Proposed change for the fund.asgcard.dev page (source not public: github.com/ASGCompute/ASG-Pay is private/unavailable)

Observed in the deployed bundle: `toAddress` is upper-cased and must match `/^G[A-Z2-7]{55}$/`; `toChain` is only a label (default "Stellar").
So a 0x address renders "Missing address (?toAddress=)".

Minimal fix options:
1. Redirect Base links to the ASG Pay Fund app (drop-in, same params):
   ```ts
   const raw = params.get("toAddress")?.trim() ?? "";
   const chain = (params.get("toChain") ?? params.get("network") ?? "").toLowerCase();
   if (/^0x[0-9a-fA-F]{40}$/.test(raw) || chain === "base") {
     location.replace(`https://asgpay-fund.vercel.app/?${params.toString()}`);
   }
   ```
2. Or support Base natively: do NOT upper-case EVM addresses; validate with EIP-55
   (viem `isAddress(addr, { strict: true })`, or accept all-lowercase), and for card checkout create a Wert session
   server-side with `{ flow_type: "simple_full_restrict", commodity: "USDC", network: "base", wallet_address, currency: "USD", currency_amount }`.
