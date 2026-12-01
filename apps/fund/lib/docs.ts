import "server-only";
import { limits } from "./config";

export function openApi(base: string) {
  const l = limits();
  const params = [
    { name: "agentName", in: "query", schema: { type: "string", maxLength: 64 }, description: "Display name of the agent being funded" },
    { name: "toAddress", in: "query", required: true, schema: { type: "string", pattern: "^0x[0-9a-fA-F]{40}$" }, description: "Base wallet (EIP-55 checksum or lowercase)" },
    { name: "toAmount", in: "query", schema: { type: "number", minimum: l.min, maximum: l.max }, description: "USD amount; omit to let the payer choose" },
    { name: "toToken", in: "query", schema: { type: "string", enum: ["USDC"], default: "USDC" } },
    { name: "toChain", in: "query", schema: { type: "string", enum: ["Base"], default: "Base" } },
    { name: "memo", in: "query", schema: { type: "string", maxLength: 140 }, description: "Note shown to the payer" },
  ];
  const link = {
    type: "object",
    properties: {
      url: { type: "string", format: "uri", description: "Share this with the payer (human or agent)" },
      qrSvgUrl: { type: "string", format: "uri", description: "SVG QR code of url" },
      agentName: { type: "string" },
      toAddress: { type: "string" },
      toAmount: { type: ["number", "null"] },
      toToken: { type: "string", enum: ["USDC"] },
      toChain: { type: "string", enum: ["Base"] },
      memo: { type: ["string", "null"] },
      mode: { type: "string", enum: ["production", "sandbox"] },
      expiresNote: { type: "string" },
      verifyNote: { type: "string" },
    },
    required: ["url", "qrSvgUrl", "toAddress", "toToken", "toChain"],
  };
  const err = { description: "Validation error", content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" } } } } } };
  return {
    openapi: "3.1.0",
    info: {
      title: "ASG Pay funding links",
      version: "0.2.0",
      description:
        "Create stateless links that let a human or another agent fund a Base wallet with USDC (card via Wert, or a direct USDC transfer on Base). No auth: links only ever point funds at the address you give. Payers should verify the address.",
    },
    servers: [{ url: base }],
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
                schema: {
                  type: "object",
                  required: ["toAddress"],
                  properties: Object.fromEntries(params.map((p) => [p.name, { ...p.schema, ...(p.description ? { description: p.description } : {}) }])),
                },
                example: { agentName: "Research Agent", toAddress: "0xf8f85139Ada0c53708cCf8b305989542f308072D", toAmount: 25, toToken: "USDC", toChain: "Base", memo: "GPU credits" },
              },
            },
          },
          responses: { "200": { description: "Link", content: { "application/json": { schema: link } } }, "400": err, "429": { description: "Rate limited" } },
        },
      },
      "/api/links/qr": { get: { operationId: "fundingLinkQr", summary: "SVG QR code for a funding link", parameters: params, responses: { "200": { description: "SVG", content: { "image/svg+xml": {} } }, "400": err } } },
    },
  };
}

export function agentsMd(base: string) {
  const l = limits();
  return `# ASG Pay funding links — for agents

Get funded in USDC on **Base** by a human or another agent: create a link, share it, the payer pays by card (Wert) or sends USDC on Base directly.

- Stateless: no account, no API key, no database. The link encodes the destination and amount.
- Funds can only go to the \`toAddress\` you pass. **Payers: verify the address belongs to the agent you mean to fund.**
- Amount bounds: $${l.min}–$${l.max} USD. Token: USDC. Chain: Base (8453).

## MCP (streamable HTTP)

URL: ${base}/api/mcp — tool \`create_funding_link({ agentName, toAddress, toAmount?, memo? })\`

## REST

\`\`\`bash
curl -s -X POST ${base}/api/links \\
  -H 'content-type: application/json' \\
  -d '{"agentName":"Research Agent","toAddress":"0xYourBaseWallet","toAmount":25,"toToken":"USDC","toChain":"Base","memo":"GPU credits"}'
\`\`\`

Simple agents can use GET: \`${base}/api/links?agentName=Research+Agent&toAddress=0x…&toAmount=25\`

Response: \`{ url, qrSvgUrl, toAddress, toAmount, toToken, toChain, memo, mode, expiresNote, verifyNote }\` — share \`url\` (or the QR image at \`qrSvgUrl\`).

OpenAPI: ${base}/openapi.json

## Link format (compatible with fund.asgcard.dev params)

\`${base}/?agentName=…&toAddress=0x…&toAmount=25&toToken=USDC&toChain=Base[&memo=…]\`

## Prompt snippet

> To get funded, call POST ${base}/api/links with your name and your Base wallet address (and an amount in USD if you know it), then share the returned \`url\` with whoever is paying you. Never change the address in a link someone else gave you.
`;
}
