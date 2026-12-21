# x402 Router: MCP server + free API to find and pay the right x402 endpoint

[![MCP](https://img.shields.io/badge/MCP-server-blue)](https://modelcontextprotocol.io)
[![x402](https://img.shields.io/badge/x402-discovery%20%26%20router-black)](https://x402.org)
[![Chains](https://img.shields.io/badge/chains-Base%20%7C%20Solana-0052FF)](#)
[![USDC](https://img.shields.io/badge/pay-USDC-2775CA)](#)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Docker build](https://github.com/camerxnduff/x402-router-mcp/actions/workflows/docker.yml/badge.svg)](https://github.com/camerxnduff/x402-router-mcp/actions/workflows/docker.yml)

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-camerxnduff-x402-router-mcp-f76c7ec2/badge.svg)](https://www.tensorblock.co/mcp/servers/github-camerxnduff-x402-router-mcp-f76c7ec2)

**60,000+ live-verified x402 pay-per-call endpoints across 7,200+ hosts, probed continuously and scored 0-100 for reliability.**

**Provider badges.** x402 API providers whose endpoints pass our live HTTP 402 and reliability checks can embed the Verified Live pill, or the Meta-style inline name tick right beside their API name. Both are free and link to the provider's public status page:

- Pill: `[![x402 Router: Verified Live](https://x402route.com/badge/<host>.svg)](https://x402route.com/status/<host>)` ([example](https://x402route.com/badge/api.nansen.ai.svg))
- Inline name tick: `YourAPI [![X402 Verified](https://x402route.com/badge/<host>.svg?style=tick)](https://x402route.com/status/<host>)` ([example](https://x402route.com/badge/api.nansen.ai.svg?style=tick))
- Get yours: [x402route.com/badges](https://x402route.com/badges)

Agents don't need to know which x402 API is up. Ask the router.

**Keywords:** x402, MCP, MCP server, AI agents, agent payments, pay-per-call APIs, USDC, Base, Solana, x402 discovery, x402 router, x402 registry, HTTP 402.

- **Live router:** https://x402route.com (OpenAPI: [/openapi.json](https://x402route.com/openapi.json) · x402 discovery: [/.well-known/x402](https://x402route.com/.well-known/x402) · health: [/health](https://x402route.com/health))
- **Dashboard / registry:** https://x402route.com/dashboard
- **Status (uptime, crawl freshness, on-chain receipts):** https://x402route.com/status
- **For LLMs:** https://x402route.com/llms.txt

## One-command setup (hosted MCP, nothing to install)

Register the hosted MCP endpoint `https://x402route.com/mcp` (Streamable HTTP, no auth) with Claude Code, Cursor and Codex in one line:
```bash
curl -fsSL https://x402route.com/install.sh | bash
```
- Preview first, changing nothing: `curl -fsSL https://x402route.com/install.sh | bash -s -- --dry-run`
- One client only: `... | bash -s -- --client cursor` (or `claude`, `codex`, `all`)
- Health check (read-only, never pays): `curl -fsSL https://x402route.com/install.sh | bash -s -- doctor`
- What each tool can do and cost: `curl -fsSL https://x402route.com/install.sh | bash -s -- capabilities`

The script ([read it first](https://x402route.com/install.sh)) needs no keys, never pays and backs up every config file it changes to `<file>.<timestamp>.bak`. Claude Code is registered with `claude mcp add --transport http --scope user x402-router https://x402route.com/mcp`, Cursor in `~/.cursor/mcp.json`, Codex in `~/.codex/config.toml`.
The hosted server has 11 tools: 9 free and read-only, plus `route_paid` ($0.01 USDC) and `check_endpoint_paid` ($0.002 USDC), which only settle when your x402 client signs a payment. Machine-readable: [/capabilities](https://x402route.com/capabilities), [/doctor](https://x402route.com/doctor).

Listed on [x402-list](https://x402-list.com/services/x402-router) (14/14 compliance checks, grade A).

## One-line stdio setup (npx)

For stdio-only MCP hosts, or anywhere you would rather launch a local command than configure a remote URL, run the published bridge [`x402-mcp-router`](https://www.npmjs.com/package/x402-mcp-router). It forwards JSON-RPC to the hosted endpoint `https://x402route.com/mcp`, holds no wallet or keys, and needs Node.js 18+.

```bash
npx -y x402-mcp-router
```

Claude Desktop, Cursor or Windsurf:
```json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
```

Claude Code:
```bash
claude mcp add x402-router -- npx -y x402-mcp-router
```

Hosts that support remote MCP directly can keep using the hosted HTTP endpoint `https://x402route.com/mcp` (see above).

## Quick start (MCP, 30 seconds)

The server is **read-only**: it holds no keys and never pays. It exposes four tools:
`search_x402_endpoints`, `route_x402_request`, `get_registry_stats`, `get_paid_route_requirements`.

### Option A: uvx (no clone, no PyPI needed)
Claude Desktop (`claude_desktop_config.json`) or Cursor (`~/.cursor/mcp.json`):
```json
{
  "mcpServers": {
    "x402-router": {
      "command": "uvx",
      "args": ["--from", "git+https://github.com/camerxnduff/x402-router-mcp#subdirectory=mcp-server", "x402-router-mcp"]
    }
  }
}
```

### Option B: Docker
```json
{
  "mcpServers": {
    "x402-router": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "ghcr.io/camerxnduff/x402-router-mcp:latest"]
    }
  }
}
```
Or build it yourself: `docker build -t x402-router-mcp .` and use `x402-router-mcp` as the image name.

### Option C: from source
```bash
git clone https://github.com/camerxnduff/x402-router-mcp
cd x402-router-mcp/mcp-server
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python test_client.py   # calls the live router, read-only
```
```json
{"mcpServers":{"x402-router":{"command":"/abs/path/x402-router-mcp/mcp-server/.venv/bin/python","args":["/abs/path/x402-router-mcp/mcp-server/server.py"]}}}
```
Streamable HTTP: `python server.py --http 8000` serves `http://localhost:8000/mcp`.
Env overrides: `X402_ROUTER_URL`, `X402_DASHBOARD_URL`.

## Try it with no install (curl)
```bash
# best live Base endpoint for a category (free preview)
curl -s -X POST https://x402route.com/route \
  -H 'content-type: application/json' -d '{"category":"Finance","chain":"Base"}'

# search the registry
curl -s 'https://x402route.com/api/endpoints?q=weather&chain=Base&limit=5'
```

### Free trial of the paid route
**3 free trial calls per wallet per day, no payment needed.** Add `X-402-Trial: <your wallet address>` (EVM `0x…` or Solana) to `/route/paid` and you get the same full ranked answer a paid call returns, with headers `X-402-Trial: true` and `X-402-Trial-Remaining: N`. Limits: 3 per wallet and 3 per IP per UTC day, from a shared pool of 100 a day. After that you get the normal x402 402 (plus `X-402-Trial-Remaining: 0`). Nothing is signed or charged.
```bash
curl -i -X POST https://x402route.com/route/paid \
  -H 'content-type: application/json' -H 'X-402-Trial: 0xYourWalletAddress' -d '{"q":"weather"}'
```
When the trial is used up, the 402 keeps the standard x402 fields and `PAYMENT-REQUIRED` header unchanged and adds a `how_to_pay` field (copy-paste TypeScript and Python clients) plus an `X-402-Pay-Help` header.

### What a paid (or trial) call adds over the free list
- **`best`, live-checked:** the top candidates are re-checked moments before the answer (an unpaid request that must come back HTTP 402), so the pick is up right now. `best.live_check` shows the status, HTTP code, latency and time. Endpoints that fail the check are skipped.
- **`fallbacks`:** up to 4 alternates in order, so an agent can retry without a second lookup.
- **`ranked`:** up to 25 matches, each with `reliability_pct` (the share of the last 20 crawl probes that answered 402).
- **`memory`:** a paying wallet's last good endpoint for the same filters is tried first on its next call (stored per payer wallet, never published).

### Public proof and reliability scores (free)
- [/live](https://x402route.com/live) ([JSON](https://x402route.com/live.json)): uptime, endpoints checked, success rates, free-trial and paid call counts. Aggregate numbers only, no wallet data.
- [/reliability](https://x402route.com/reliability?q=weather&limit=25): the most reliable LIVE endpoints for a query, with `reliability_pct`; `/reliability?url=<endpoint>` for one endpoint.

## Starter Kit (Copy-Paste Examples)

Copy, paste, run: [**`examples/starter-kit/`**](examples/starter-kit). It has a 30-second quickstart plus working TypeScript, Python and Solana USDC examples and MCP configs for Cursor, Windsurf, Claude Desktop and Claude Code.

- **60,000+ verified live x402 endpoints** across **7,200+ hosts**, paid in **Base and Solana USDC** (plus more EVM chains)
- **`POST /route/paid`: $0.01 USDC**, **`GET /check/paid`: $0.002 USDC**, **`GET /preflight`: free**
- **3 free trial calls per day** on `/route/paid` with `X-402-Trial: <your wallet address>`
- The examples default to free `/search`, `/preflight` and trial calls; they only pay when you set `PAY=1`.

## Why
Thousands of x402 endpoints exist, and many are dead, misconfigured or slow. The router probes every one, checks that its 402 body is valid (version, scheme, network, payTo, asset, amount), and ranks by uptime and latency, so an agent gets a working endpoint with a known price.

## HTTP API
| Endpoint | What |
|---|---|
| `GET /api/endpoints?q=&chain=&category=&max_price=&min_score=&sort=&limit=` | Search LIVE endpoints, best first |
| `GET /api/summary` | Counts by chain, category, source |
| `GET /api/registry` | Full registry (gzip) |
| `POST /route` (router) | Best match + top 3, free |
| `POST /route/paid` (router) | **$0.01 USDC** (x402, Base; Solana accepted): full ranked list (up to 25) with latency, reliability, price, payTo/networks and a ready-to-pay best pick. Free trial: 3 calls per wallet per day with the `X-402-Trial` header |
| `GET /check/paid?url=` (router) | **$0.002 USDC** (x402): fresh live probe of one endpoint: is it up, latency, the real price and payTo it asks for now |

Examples: [`examples/`](examples) (curl, Python, TypeScript) and [`examples/frameworks/`](examples/frameworks) (LangChain, CrewAI, Coinbase AgentKit, x402 clients). Guides: https://x402route.com/integrations

## MCP tools
| Tool | Cost |
|---|---|
| `search_x402_endpoints`, `route_x402_request`, `get_registry_stats`, `get_paid_route_requirements` | Free |
| `find_best_x402_endpoint` | $0.01 USDC per call |
| `check_x402_endpoint` | $0.002 USDC per call |

Paid tools pay inside the tool call. To enable them:
```bash
pip install "x402-router-mcp[pay] @ git+https://github.com/camerxnduff/x402-router-mcp#subdirectory=mcp-server"
export X402_EVM_PRIVATE_KEY=0x...      # a dedicated, low-balance Base wallet holding a little USDC
export X402_MAX_PAYMENT_USD=0.01       # per-call cap (default 0.01)
```
Without a key, the paid tools return the price and the x402 payment requirements instead of paying.

## Trust and transparency
- **Public status page:** [/status](https://x402route.com/status) ([JSON](https://x402route.com/status.json)) shows uptime, the last successful crawl, LIVE counts and every settled payment with a block-explorer link. Numbers come from the router's own counters and settle log; nothing is estimated.
- **Evidence report:** [/evidence/report](https://x402route.com/evidence/report?format=html) ([Markdown](https://x402route.com/evidence/report?format=md) · [JSON](https://x402route.com/evidence/report)) collects reliability, change-feed, freshness and on-chain figures in one file. Every block carries an evidence record (`record_id`, `observed_at`, `confidence`, `coverage`, `sample_scope`, `unknowns`, `source`), and the `unknowns` list says what is not verified. Add `?url=<endpoint>` for one endpoint or `&download=1` to save it.
- **Machine-readable discovery:** [/.well-known/x402](https://x402route.com/.well-known/x402), [/.well-known/ard.json](https://x402route.com/.well-known/ard.json), [/.well-known/agent-card.json](https://x402route.com/.well-known/agent-card.json), [/openapi.json](https://x402route.com/openapi.json), [/llms.txt](https://x402route.com/llms.txt).
- **This MCP server is read-only by default:** no keys, no payments. The optional paid tools only pay when you set your own wallet key, and each call is capped by `X402_MAX_PAYMENT_USD`.

## Payments
x402 v2: Base USDC first, Solana USDC as fallback, settled through the PayAI facilitator.

## License
MIT
