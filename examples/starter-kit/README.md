# X402 Router starter kit

Find a working x402 API for a task, check it before you pay, then call it. Copy, paste, run.

**X402 Router**: https://router-production-ab89.up.railway.app

- **60,000+ verified live x402 endpoints** across **7,200+ hosts** (checked 20 Dec 2026)
- Pay the router in **USDC on Base and Solana, plus 7 more EVM chains** (Polygon, Arbitrum, Avalanche, Sei, X Layer, Monad, World Chain)
- \`POST /route/paid\`: **$0.01 USDC**. Full ranked list with a live-checked best pick and fallbacks
- \`GET /check/paid?url=\`: **$0.002 USDC**. Live-checks one endpoint right now
- \`GET /preflight?url=\`: **free**. pass / warn / fail / unknown verdict before you pay
- **3 free trial calls per day** on \`/route/paid\`: add the header \`X-402-Trial: <your wallet address>\`

## Why agents call /preflight + /route/paid before paying an x402 endpoint

An x402 endpoint answers with HTTP 402 and its payment terms. Nothing tells the agent whether that endpoint is up, whether its terms are valid, or whether a cheaper, more reliable one exists. Paying first and finding out later wastes money and breaks agent loops.

1. **\`/search\`** (free) lists LIVE candidates for the task, most reliable first.
2. **\`/preflight\`** (free) gives a verdict for one candidate from the router's stored probes: is it live, is its 402 valid, is it mainnet, what trust grade does it have.
3. **\`/route/paid\`** ($0.01, or a free trial call) returns a **live-checked best pick** with fallbacks and a ready-to-pay \`pay\` block, so the agent pays the target endpoint only after it has been checked.

## 30-second quickstart

### curl (free)
\`\`\`sh
R=https://router-production-ab89.up.railway.app

# 1. Find LIVE x402 endpoints for a task
curl -s "$R/search?q=weather&chain=Base&limit=5"

# 2. Check one endpoint before paying it
curl -s "$R/preflight?url=https://verify-oracle.run402.com/api/weather"

# 3. Free trial of the paid route: 3 per wallet per day, same answer as a paid call
curl -s -X POST "$R/route/paid" -H 'content-type: application/json' \
  -H 'X-402-Trial: 0xYourWalletAddress' -d '{"q":"weather","chain":"Base"}'
\`\`\`

### TypeScript (Node 20+)
\`\`\`sh
cd typescript && npm install
WALLET=0xYourWalletAddress npx tsx route-and-pay.ts "weather"          # free search + preflight + trial
PAY=1 EVM_PRIVATE_KEY=0x... npx tsx route-and-pay.ts "weather"         # pay 0.01 USDC on Base
\`\`\`

### Python (3.10+)
\`\`\`sh
cd python && pip install -r requirements.txt
WALLET=0xYourWalletAddress python route_agent.py "weather"             # free search + preflight + trial
PAY=1 EVM_PRIVATE_KEY=0x... python route_agent.py "weather"            # pay 0.01 USDC on Base
\`\`\`

### Solana USDC
\`\`\`sh
cd typescript && npm install @x402/svm @solana/kit @scure/base
npx tsx ../solana/solana-route.ts "weather"                            # free search + preflight
PAY=1 SOLANA_PRIVATE_KEY=<base58 secret key> npx tsx ../solana/solana-route.ts "weather"
\`\`\`

### MCP (Claude Desktop, Cursor, Windsurf)
Remote Streamable HTTP server, no install, no auth: \`https://router-production-ab89.up.railway.app/mcp\`

Ready-made configs are in [\`mcp/mcp-config.json\`](mcp/mcp-config.json). Copy only the block for your client.

Cursor (\`~/.cursor/mcp.json\`):
\`\`\`json
{ "mcpServers": { "x402-router": { "url": "https://router-production-ab89.up.railway.app/mcp" } } }
\`\`\`

Windsurf (\`~/.codeium/windsurf/mcp_config.json\`):
\`\`\`json
{ "mcpServers": { "x402-router": { "serverUrl": "https://router-production-ab89.up.railway.app/mcp" } } }
\`\`\`

Claude Desktop (\`claude_desktop_config.json\`; it loads local servers only, so \`mcp-remote\` bridges to the remote endpoint and needs Node 18+). Or skip the file: Settings, Connectors, Add custom connector, paste the \`/mcp\` URL.
\`\`\`json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "mcp-remote", "https://router-production-ab89.up.railway.app/mcp", "--transport", "http-only"] } } }
\`\`\`

Claude Code: \`claude mcp add --transport http x402-router https://router-production-ab89.up.railway.app/mcp\`

#### stdio alternative: \`npx -y x402-mcp-router\`

For stdio-only hosts, launch the published bridge [\`x402-mcp-router\`](https://www.npmjs.com/package/x402-mcp-router) (Node.js 18+). It forwards to the same hosted \`/mcp\` endpoint and holds no keys. The same block works in Cursor (\`~/.cursor/mcp.json\`), Windsurf (\`~/.codeium/windsurf/mcp_config.json\`) and Claude Desktop (\`claude_desktop_config.json\`):
\`\`\`json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
\`\`\`

Claude Code (stdio): \`claude mcp add x402-router -- npx -y x402-mcp-router\`

Free MCP tools include \`search_x402_endpoints\`, \`route_x402_request\`, \`preflight_x402_endpoint\`, \`compare_x402_endpoints\` and \`search_x402_catalog\`. The paid tools \`route_paid\` (0.01 USDC) and \`check_endpoint_paid\` (0.002 USDC) return the payment requirements in the tool result; the client signs and retries with the payment in \`params._meta["x402/payment"]\`.

## Paying /route/paid (x402 v2)

1. \`POST /route/paid\` without payment returns **HTTP 402** with the \`PAYMENT-REQUIRED\` header (base64 JSON listing \`accepts[]\` on all 9 networks).
2. The x402 client picks one entry, signs it, and retries the same request with **\`PAYMENT-SIGNATURE: base64(PaymentPayload)\`**. The legacy \`X-PAYMENT\` (v1) header is also accepted.
3. Success is **HTTP 200** plus a \`PAYMENT-RESPONSE\` header with the settlement receipt.

| Network | Network id | Price |
|---|---|---|
| Base | \`eip155:8453\` | 0.01 USDC (10,000 atomic) |
| Solana | \`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp\` | 0.01 USDC |
| Polygon, Arbitrum, Avalanche, Sei, X Layer, Monad, World Chain | \`eip155:137\`, \`42161\`, \`43114\`, \`1329\`, \`196\`, \`143\`, \`480\` | 0.01 USDC |

Payments are gasless signatures: the wallet needs USDC on the chosen network, not ETH or SOL. On Solana the facilitator's fee payer covers the network fee.

Full walkthrough: [\`/pay/first\`](https://router-production-ab89.up.railway.app/pay/first). API reference: [\`/openapi.json\`](https://router-production-ab89.up.railway.app/openapi.json).

## Filters for /search, /route and /route/paid

All optional: \`q\` (keywords), \`chain\` (e.g. \`Base\`, \`Solana\`, \`eip155:8453\`), \`category\` (e.g. \`AI\`, \`Data\`, \`Finance\`), \`max_price\` (USDC), \`agent\`. \`/search\` also takes \`limit\`. \`/preflight\` and \`/check/paid\` take \`url\`.

## Reading the answer

- \`/search\`: \`endpoints[]\` with \`url\`, \`price_usdc\`, \`reliability_pct\`, \`chains\`, \`networks\`, \`trust\` (score, grade).
- \`/preflight\`: \`verdict\`, \`can_pay\`, \`reasons\`, \`trust\`, \`price_usdc\`. A \`pass\` covers the unpaid 402 challenge only, not what the endpoint returns after payment.
- \`/route/paid\`: \`best\` (with a \`pay\` block), \`fallbacks\`, \`ranked\` (up to 25), \`total_matches\`, \`tier\` (\`trial\` or \`paid\`). \`fee\`, \`total\` and \`fee_receiver\` are legacy estimates and are **not charged**; the router charges a flat 0.01 USDC.

## Safety

- Never send a private key or seed phrase to any endpoint. Keys stay in your local environment.
- The examples never pay unless you set \`PAY=1\`.
- Pay only the receivers listed in the 402 or at [\`/.well-known/x402\`](https://router-production-ab89.up.railway.app/.well-known/x402).

## Files

| File | What it shows |
|---|---|
| \`typescript/route-and-pay.ts\` | Free \`/search\` + \`/preflight\`, \`X-402-Trial\` trial, paid \`/route/paid\` on Base USDC |
| \`python/route_agent.py\` | Same flow with httpx, plus an x402 payment hook |
| \`solana/solana-route.ts\` | Paying \`/route/paid\` with Solana USDC, pinned to the router's Solana terms |
| \`mcp/mcp-config.json\` | Remote MCP configs for Cursor, Windsurf and Claude Desktop, plus the \`npx -y x402-mcp-router\` stdio configs |
