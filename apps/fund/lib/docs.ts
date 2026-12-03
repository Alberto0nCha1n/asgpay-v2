import "server-only";
import { NETWORKS } from "./assets";
import { btcFundingCopy, cardFundingCopy, limits, wertBtcEnabled } from "./config";

const NETWORK_NAMES = NETWORKS.map((n) => n.name);
const ASSET_IDS = [...new Set(NETWORKS.flatMap((n) => n.assets.map((a) => a.id)))];

export function openApi(base: string) {
  const l = limits();
  const params = [
    { name: "agentName", in: "query", schema: { type: "string", maxLength: 64 }, description: "Display name of the agent being funded. Shown to the payer as unverified. Must not mention ASG Pay, ASG, Wert or Vercel or contain a URL (400)." },
    { name: "toAddress", in: "query", required: true, schema: { type: "string", maxLength: 128 }, description: "Wallet on the chosen network: 0x… (EVM, EIP-55 or lowercase), Bitcoin mainnet bc1q…/bc1p…/1…/3…, or a Solana base58 address" },
    { name: "toAmount", in: "query", schema: { type: "number", minimum: l.min, maximum: l.max }, description: wertBtcEnabled() ? "USD amount; omit to let the payer choose. Card minimum for BTC is $30 (Wert)." : "USD amount; omit to let the payer choose. Bitcoin is funded by a direct BTC transfer; card checkout for BTC is coming soon." },
    { name: "toToken", in: "query", schema: { type: "string", enum: [...ASSET_IDS, "ANY"], default: "USDC" }, description: "Coin. ANY lets the payer pick a coin on the network. Default USDC (BTC on Bitcoin)." },
    { name: "toChain", in: "query", schema: { type: "string", enum: NETWORK_NAMES, default: "Base" }, description: "Network. Default Base, or guessed from a Bitcoin/Solana address." },
    { name: "memo", in: "query", schema: { type: "string", maxLength: 140 }, description: "Note shown to the payer. Shown to the payer as unverified. Must not mention ASG Pay, ASG, Wert or Vercel or contain a URL (400)." },
    { name: "mode", in: "query", schema: { type: "string", enum: ["sandbox"] }, description: "Wert sandbox test checkout; crypto transfers disabled" },
  ];
  const link = {
    type: "object",
    properties: {
      url: { type: "string", format: "uri", description: "Share this with the payer (human or agent)" },
      qrSvgUrl: { type: "string", format: "uri", description: "SVG QR code of url" },
      agentName: { type: "string" },
      toAddress: { type: "string" },
      toAmount: { type: ["number", "null"] },
      toToken: { type: "string", enum: ASSET_IDS },
      toChain: { type: "string", enum: NETWORK_NAMES },
      network: { type: "string" },
      caip2: { type: "string" },
      memo: { type: ["string", "null"] },
      mode: { type: "string", enum: ["production", "sandbox"] },
      cardAvailable: { type: "boolean", description: "Whether card checkout (Wert) is offered for this coin in this mode. False for BTC until card checkout is re-enabled." },
      assetChoice: { type: "string", enum: ["fixed", "payer"] },
      availableAssets: { type: "array", items: { type: "string" } },
      expiresNote: { type: "string" },
      verifyNote: { type: "string" },
    },
    required: ["url", "qrSvgUrl", "toAddress", "toToken", "toChain"],
  };
  const err = { description: "Validation error", content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" } } } } } };
  const policyBody = {
    type: "object",
    required: ["agentName", "maxPerTransactionUsd"],
    properties: {
      agentName: { type: "string", maxLength: 64 },
      wallets: { type: "array", items: { type: "object", properties: { network: { type: "string", enum: NETWORK_NAMES }, address: { type: "string" } } } },
      maxPerTransactionUsd: { type: "number" },
      dailyLimitUsd: { type: ["number", "null"] },
      weeklyLimitUsd: { type: ["number", "null"] },
      monthlyLimitUsd: { type: ["number", "null"] },
      allowedNetworks: { type: "array", items: { type: "string" } },
      allowedAssets: { type: "array", items: { type: "string", enum: ASSET_IDS } },
      allowedRecipients: { type: "array", items: { type: "string" } },
      blockedRecipients: { type: "array", items: { type: "string" } },
      requireApprovalAboveUsd: { type: ["number", "null"] },
    },
  };
  const bearer = [{ bearerAuth: [] }];
  return {
    openapi: "3.1.0",
    info: {
      title: "ASG Pay funding links and spend policies",
      version: "0.3.0",
      description:
        `Create stateless links that let a human or another agent fund a wallet in Bitcoin, or USDC/ETH/USDT/POL/SOL on Base, Ethereum, Arbitrum, Polygon or Solana. ${btcFundingCopy()} ${cardFundingCopy()} Create spend policies and check payments against them. Funding links need no auth; payers should verify the address.`,
    },
    servers: [{ url: base }],
    components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", description: "Policy ownerToken (manage) or agentToken (record spends)" } } },
    paths: {
      "/api/links": {
        get: { operationId: "createFundingLinkGet", summary: "Create a funding link (query params)", parameters: params, responses: { "200": { description: "Link", content: { "application/json": { schema: link } } }, "400": err, "429": { description: "Rate limited" } } },
        post: {
          operationId: "createFundingLink",
          summary: "Create a funding link",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { type: "object", required: ["toAddress"], properties: Object.fromEntries(params.map((p) => [p.name, { ...p.schema, ...(p.description ? { description: p.description } : {}) }])) },
                example: { agentName: "Research Agent", toAddress: "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0", toAmount: 50, toToken: "BTC", toChain: "Bitcoin" },
              },
            },
          },
          responses: { "200": { description: "Link", content: { "application/json": { schema: link } } }, "400": err, "429": { description: "Rate limited" } },
        },
      },
      "/api/links/qr": { get: { operationId: "fundingLinkQr", summary: "SVG QR code for a funding link", parameters: params, responses: { "200": { description: "SVG", content: { "image/svg+xml": {} } }, "400": err } } },
      "/api/assets": { get: { operationId: "listSupportedAssets", summary: "Networks, coins and card availability", responses: { "200": { description: "Supported networks" } } } },
      "/api/policies": {
        post: { operationId: "createSpendPolicy", summary: "Create a spend policy (returns ownerToken and agentToken once)", requestBody: { required: true, content: { "application/json": { schema: policyBody } } }, responses: { "201": { description: "Created" }, "400": err } },
      },
      "/api/policies/{id}": {
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        get: { operationId: "getSpendPolicy", summary: "Read a policy and recent spend", responses: { "200": { description: "Policy" }, "404": err } },
        put: { operationId: "updateSpendPolicy", summary: "Change a policy (ownerToken)", security: bearer, requestBody: { required: true, content: { "application/json": { schema: { ...policyBody, required: [] } } } }, responses: { "200": { description: "Policy" }, "401": err, "404": err } },
        delete: { operationId: "deleteSpendPolicy", summary: "Delete a policy (ownerToken)", security: bearer, responses: { "200": { description: "Deleted" }, "401": err, "404": err } },
      },
      "/api/policies/{id}/check": {
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        post: {
          operationId: "checkPayment",
          summary: "Check a payment: allow | deny | require_approval. record=true (agentToken) adds an allowed payment to the ledger.",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["amountUsd"], properties: { amountUsd: { type: "number", minimum: 0.01, description: "USD, at least 0.01; counted in whole cents (rounded up)" }, recipient: { type: "string" }, network: { type: "string" }, asset: { type: "string" }, memo: { type: "string" }, record: { type: "boolean" } } } } } },
          responses: { "200": { description: "Decision with per-gate results" }, "401": err, "404": err },
        },
      },
    },
  };
}

export function agentsMd(base: string) {
  const l = limits();
  const nets = NETWORKS.map((n) => `- **${n.name}**: ${n.assets.map((a) => a.id).join(", ")}`).join("\n");
  return `# ASG Pay for agents: funding links and spend policies

Get funded by a human or another agent in **Bitcoin** or in USDC, ETH, USDT, POL and SOL on the network you use: create a link and share it. ${btcFundingCopy()} ${cardFundingCopy()} Then set a spend policy so you only spend what your owner allows.

- Funding links are stateless: no account, no API key, no database. The link encodes the network, coin, destination and amount.
- Funds can only go to the \`toAddress\` you pass. **Payers: verify the address belongs to the agent you mean to fund.**
- Token contracts, burn addresses and system programs are refused as \`toAddress\`. \`agentName\` and \`memo\` are shown to the payer as unverified and may not mention ASG Pay, ASG, Wert or Vercel or contain links.
- Amount bounds: $${l.min}–$${l.max} USD.

## Networks and coins

${nets}

Default: USDC on Base. Live list: ${base}/api/assets

## MCP (streamable HTTP)

URL: ${base}/api/mcp

- \`create_funding_link({ agentName, toAddress, network?, asset?, toAmount?, memo?, sandbox? })\`
- \`list_supported_assets()\`
- \`create_spend_policy({ agentName, maxPerTransactionUsd, dailyLimitUsd?, weeklyLimitUsd?, monthlyLimitUsd?, allowedNetworks?, allowedAssets?, allowedRecipients?, blockedRecipients?, requireApprovalAboveUsd?, wallets? })\`
- \`get_spend_policy({ policyId })\`, \`update_spend_policy({ policyId, ownerToken, ... })\`
- \`check_payment({ policyId, amountUsd, recipient?, network?, asset?, record?, agentToken? })\`

## REST

\`\`\`bash
# Bitcoin
curl -s -X POST ${base}/api/links -H 'content-type: application/json' \\
  -d '{"agentName":"Research Agent","toAddress":"bc1q…","toAmount":50,"toToken":"BTC","toChain":"Bitcoin"}'

# USDC on Base (default)
curl -s -X POST ${base}/api/links -H 'content-type: application/json' \\
  -d '{"agentName":"Research Agent","toAddress":"0xYourBaseWallet","toAmount":25}'
\`\`\`

Simple agents can use GET: \`${base}/api/links?agentName=Research+Agent&toAddress=…&toChain=Solana&toToken=SOL\`

Response: \`{ url, qrSvgUrl, toAddress, toAmount, toToken, toChain, network, caip2, cardAvailable, mode, verifyNote, … }\`. Share \`url\` (or the QR image at \`qrSvgUrl\`).

OpenAPI: ${base}/openapi.json

## Spend policies

1. \`POST ${base}/api/policies\` with your limits. Save \`ownerToken\` (for your owner) and \`agentToken\` (for you). They are shown once.
2. Right before every payment: \`POST ${base}/api/policies/{id}/check\` with \`{ amountUsd, recipient, network, asset, "record": true }\` and \`Authorization: Bearer <agentToken>\`. Pay **only** on \`decision: "allow"\` (an allowed payment is recorded, so daily/weekly/monthly limits count it). On \`require_approval\`, ask your owner first. On \`deny\`, don't pay. Without \`record\` the check is a dry run.

ASG Pay Fund doesn't move money itself: the policy is enforced by the paying agent or wallet calling \`check\`. Money coming in through funding links is never limited.

Swaps and bridges: the ASG Pay v1 SDK source (github.com/ASGCompute/ASGCompute-ows-agent-pay) has DEX swap and cross-chain bridge providers (OKX OnchainOS; requires OKX API credentials and a signing wallet), not included in the published @asgcard/pay 0.3.0 and **not available through this API**. Fund the agent directly in the coin and network it needs instead.

## Link format (compatible with fund.asgcard.dev params)

\`${base}/?agentName=…&toAddress=…&toAmount=25&toToken=USDC&toChain=Base[&memo=…][&mode=sandbox]\`

## Prompt snippet

> To get funded, call POST ${base}/api/links with your name, your wallet address, the network (Base, Bitcoin, Ethereum, Arbitrum, Polygon or Solana) and coin (e.g. BTC, USDC, ETH, SOL), and an amount in USD if you know it, then share the returned \`url\` with whoever is paying you. Never change the address in a link someone else gave you. Before you spend, call POST ${base}/api/policies/<policyId>/check and only pay if the decision is "allow".
`;
}
