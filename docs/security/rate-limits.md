# Rate limits and request-size limits

Covers security review findings **H2** (unbounded MCP input, quadratic Base58 decode), **M6** (per-instance rate limits, JSON-RPC batches) and **L1** (body limits trusted `Content-Length`).

## What the code enforces (this repo)

- **Max lengths before parsing.** `apps/fund/lib/input-limits.ts` holds every limit. Addresses over 128 characters are rejected before any decoding (`validateAddressFor`, `guessAddressKind`, `base58Decode`, `resolveTarget`). MCP tools use `z.string().max(...)` on every string. REST policy and check bodies reject over-long fields with `400`.
- **Body caps while streaming.** `readCappedText` in `apps/fund/lib/http.ts` counts the bytes of the stream itself, so a chunked body or a wrong `Content-Length` cannot get past it: MCP 16 KB, links 4 KB, policies 8 KB, checks 4 KB, Wert session 2 KB.
- **No JSON-RPC batches on `/api/mcp`.** One HTTP request is one MCP call, so the per-request rate limit counts every call.
- **Generic errors.** MCP tool failures return `Internal error`; parser details are not echoed.
- **Per-instance limiter** (`lib/rate-limit.ts`): a best-effort backstop only. Each serverless instance has its own counters.

## What Alberto must apply in Vercel (not possible from code)

Vercel Firewall `rate_limit` rules cannot be committed in `vercel.json` (it only supports `deny` and `challenge` there), so they are applied in the dashboard (**asgpay-fund → Firewall → Configure → New rule**) or with the Vercel CLI from a machine linked to the `asgpay-fund` project. Check how many rate-limit rules your plan allows; if it allows only one, use the combined rule at the end.

Roll out in stages: add each rule with `--rate-limit-action log`, watch the Firewall traffic for a day, then switch the action to `rate_limit` (429). Counters are per region.

```bash
# 1. MCP: 60 requests per minute per IP
vercel firewall rules add "RL /api/mcp" \
  --condition '{"type":"path","op":"pre","value":"/api/mcp"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 60 \
  --rate-limit-keys ip --rate-limit-action log --yes

# 2. Funding links (+ QR): 60 per minute per IP
vercel firewall rules add "RL /api/links" \
  --condition '{"type":"path","op":"pre","value":"/api/links"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 60 \
  --rate-limit-keys ip --rate-limit-action log --yes

# 3. Spend policies (create/read/update/check): 120 per minute per IP
vercel firewall rules add "RL /api/policies" \
  --condition '{"type":"path","op":"pre","value":"/api/policies"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 120 \
  --rate-limit-keys ip --rate-limit-action log --yes

# 4. Wert card sessions (POST only): 10 per minute per IP
vercel firewall rules add "RL /api/wert/session" \
  --condition '{"type":"path","op":"eq","value":"/api/wert/session"}' \
  --condition '{"type":"method","op":"eq","value":"POST"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 10 \
  --rate-limit-keys ip --rate-limit-action log --yes

vercel firewall diff            # review the staged rules
vercel firewall publish --yes   # make them live (log only at first)
```

After a day of logs, switch each rule to enforce, for example:

```bash
vercel firewall rules edit "RL /api/mcp" --action rate_limit --rate-limit-window 60 --rate-limit-requests 60 --rate-limit-keys ip --rate-limit-action rate_limit --yes
vercel firewall publish --yes
```

**If the plan allows a single rate-limit rule**, use one combined rule (any of the four paths, 60 per minute per IP):

```bash
vercel firewall rules add "RL API" \
  --condition '{"type":"path","op":"pre","value":"/api/mcp"}' --or \
  --condition '{"type":"path","op":"pre","value":"/api/links"}' --or \
  --condition '{"type":"path","op":"pre","value":"/api/policies"}' --or \
  --condition '{"type":"path","op":"eq","value":"/api/wert/session"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 60 \
  --rate-limit-keys ip --rate-limit-action log --yes
```

Dashboard equivalent: a custom rule with "Request Path starts with `/api/mcp`" (etc.), action **Rate Limit**, fixed window 60 s, key IP, limit as above, then **Log** first and **Too Many Requests (429)** once verified.

Not done here: a per-IP daily cap on policy creation (needs shared storage) and enabling the managed Bot Protection ruleset; see [wert.md](wert.md) for bot protection on the card button.
