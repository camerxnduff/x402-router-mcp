# x402 Router: find, preflight-check and route to live x402 APIs

[![Verified Live](https://img.shields.io/badge/x402route.com-Verified%20Live%20endpoints-2ea44f)](https://x402route.com/status)
[![npm](https://img.shields.io/npm/v/x402-mcp-router?label=npm%20x402--mcp--router)](https://www.npmjs.com/package/x402-mcp-router)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.camerxnduff%2Fx402--router-blue)](https://registry.modelcontextprotocol.io)
[![Glama](https://glama.ai/mcp/servers/camerxnduff/x402-router-mcp/badges/score.svg)](https://glama.ai/mcp/servers/camerxnduff/x402-router-mcp)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-camerxnduff-x402-router-mcp-f76c7ec2/badge.svg)](https://www.tensorblock.co/mcp/servers/github-camerxnduff-x402-router-mcp-f76c7ec2)

**x402 Router at [https://x402route.com](https://x402route.com) indexes 60,000+ live-verified x402 pay-per-call endpoints across 7,200+ hosts.** x402route.com is growing to be the gold standard for x402 routers: every endpoint is probed, its HTTP 402 response is checked, and each one gets a reliability score, so your agent can find a working paid API, check it before paying, and route to the best match with fallbacks.

> [!IMPORTANT]
> **Make sure you have the right project.**
> - This is **x402 Router**, website **https://x402route.com**, GitHub **camerxnduff/x402-router-mcp**, npm package **`x402-mcp-router`**, MCP Registry name **`io.github.camerxnduff/x402-router`**.
> - The npm package **`x402-router-mcp`** (same words, different order) is a **different project** by a different author. Our GitHub repo happens to be named `x402-router-mcp`, but the package you install from npm is `x402-mcp-router`.
> - **x402router.com** is a different website and is not affiliated with x402route.com.
> - Quick check: the official package's homepage on npm is https://x402route.com.

## Install in one line

```bash
npx -y x402-mcp-router
```

This runs a tiny, dependency-free stdio bridge (Node.js 18+) that forwards JSON-RPC to the hosted MCP server `https://x402route.com/mcp`. It holds no wallet or keys and never pays by itself.

Hosts that support remote MCP can skip the install and connect straight to `https://x402route.com/mcp` (Streamable HTTP, no auth for the free tools).

## Client setup

**Claude Desktop**: `claude_desktop_config.json`
```json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
```

**Cursor**: `~/.cursor/mcp.json` (stdio), or use the hosted URL:
```json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
```
```json
{ "mcpServers": { "x402-router": { "url": "https://x402route.com/mcp" } } }
```

**Windsurf**: `~/.codeium/windsurf/mcp_config.json`
```json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
```
Hosted alternative for Windsurf: `{ "mcpServers": { "x402-router": { "serverUrl": "https://x402route.com/mcp" } } }`

**Cline**: Cline's MCP settings (`cline_mcp_settings.json`)
```json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
```

**Claude Code**
```bash
claude mcp add x402-router -- npx -y x402-mcp-router
```

**Codex**: `~/.codex/config.toml` (or `codex mcp add x402-router -- npx -y x402-mcp-router`)
```toml
[mcp_servers.x402-router]
command = "npx"
args = ["-y", "x402-mcp-router"]
```

**OpenClaw**: add a stdio MCP server with command `npx` and args `-y x402-mcp-router`, or point an HTTP-capable agent at `https://x402route.com/mcp`. A skill-only OpenClaw plugin (instructions that teach an agent to search and preflight through x402route.com, no wallet, no code) is prepared and will be linked here once it is published.

**n8n**: a workflow template that chains free search, free `/preflight` and free reliability lookups (it never pays) is prepared for the n8n template library and will be linked here once it is published. Until then, n8n's HTTP Request node can call the free endpoints below directly.

On Windows, if `npx` is not found, use `"command": "cmd", "args": ["/c", "npx", "-y", "x402-mcp-router"]`.

One-line setup of the hosted endpoint for Claude Code, Cursor and Codex: `curl -fsSL https://x402route.com/install.sh | bash` (add `-s -- --dry-run` to preview; it backs up configs and never pays).

## Try it with curl (free, no wallet)

```bash
# Search live x402 endpoints
curl -s 'https://x402route.com/search?q=weather&limit=5'

# Free preflight check of one endpoint before you pay
curl -s 'https://x402route.com/preflight?url=https://verify-oracle.run402.com/api/weather'

# Free provider stats for one host
curl -s 'https://x402route.com/api/provider-stats/api.nansen.ai'
```

### Free `/preflight`: pass / warn / fail before you pay

`GET https://x402route.com/preflight?url=<endpoint>` is **free**. It returns a `verdict` (`pass`, `warn`, `fail` or `unknown`), the reasons, the last probe time, success rate, price, chains, `payTo` stability and a trust grade. It uses stored measurements (the regular crawl plus a 10-minute fast tier for top endpoints), so it does not contact the endpoint on your call. A `pass` covers the unpaid HTTP 402 challenge only, not what the endpoint returns after payment.

### Verified Live badges and provider stats (free)

Providers whose endpoints pass the live HTTP 402 and reliability checks can embed a free **Verified Live** badge that links to their public status page:

- Pill: `[![x402 Router: Verified Live](https://x402route.com/badge/<host>.svg)](https://x402route.com/status/<host>)`
- Inline tick: `[![X402 Verified](https://x402route.com/badge/<host>.svg?style=tick)](https://x402route.com/status/<host>)`
- Details: [x402route.com/badges](https://x402route.com/badges)

`GET https://x402route.com/api/provider-stats/<host>` returns aggregate counts for a host (agent selections, preflight lookups, paid routes and checks, last 7 days and all time). It stores no IP addresses, User-Agents or wallets.

## MCP tools

| Tool | Cost |
|---|---|
| `search_x402_endpoints`, `route_x402_request`, `compare_x402_endpoints`, `get_endpoint_reliability`, `preflight_x402_endpoint`, `get_x402_changes`, `search_x402_catalog`, `get_paid_route_requirements`, `get_router_stats` | Free |
| `route_paid` | $0.01 USDC |
| `check_endpoint_paid` | $0.002 USDC |

Paid tools only settle when your own x402 client signs a payment. Machine-readable details: [/capabilities](https://x402route.com/capabilities), [/doctor](https://x402route.com/doctor), [/llms.txt](https://x402route.com/llms.txt).

## HTTP API

| Endpoint | What |
|---|---|
| `GET /search?q=&chain=&max_price=&limit=` | Free search over live endpoints |
| `GET /preflight?url=` | Free pass / warn / fail check before paying |
| `GET /status/<host>` | Free public status page for a provider |
| `GET /api/provider-stats/<host>` | Free aggregate provider stats |
| `POST /route` | Free best match + top 3 |
| `POST /route/paid` | $0.01 USDC: full ranked list, live-checked best pick, up to 4 fallbacks. 3 free trial calls per wallet per day with `X-402-Trial: <wallet>` |
| `GET /check/paid?url=` | $0.002 USDC: fresh live probe of one endpoint |

## Pay safely: read `charged` before retrying

When a submitted payment is not accepted, the router answers with `payment_diagnostic.charged`. Today that value is `false` (nothing was charged). The three-state version below, which adds `"unknown"`, is coming in an upcoming update:

| `charged` | Meaning | What to do |
|---|---|---|
| `false` | Nothing was charged | Fix the problem using `fix_hint` and retry only if `retryable` is true |
| `"unknown"` | The outcome is in doubt; the payment may or may not have gone through | **Do not retry or pay again automatically.** Reconcile on-chain first and ask the user |
| `true` | A payment settled | Treat it as paid and do not pay again |

### Optional helper: `x402-mcp-router/safe-payer` (upcoming in `x402-mcp-router@0.1.3`; current latest: `0.1.2`)

This helper is **not on npm yet**. It will ship with the upcoming `x402-mcp-router@0.1.3` release; the current latest on npm is `0.1.2`, which does not include `safe-payer`. The example below will work once `0.1.3` is published.

A zero-dependency client for paying `/route/paid` and `/check/paid` and then calling the recommended endpoint with up to 4 fallbacks. It checks spend caps, offers, recipients, validity windows and redirects **before** anything is signed, never holds a private key (your own signer callback signs), and honours the three-state `charged`.

```js
import { SafePayer, SafePayerError } from "x402-mcp-router/safe-payer";

const payer = new SafePayer({
  maxPerCallUsd: "0.05",
  dailyCapUsd: "1.00",
  sessionCapUsd: "0.25",
  signer: async ({ paymentRequired, accept }) => mySigner(paymentRequired, accept),
});

try {
  const out = await payer.routeAndCall({ q: "weather forecast" }, { maxCandidatePriceUsd: "0.05" });
  console.log(out.candidate.url, out.result);
} catch (e) {
  if (e instanceof SafePayerError && ["payment_in_doubt", "payment_in_doubt_locked"].includes(e.code)) {
    console.error("Payment outcome unknown: do NOT retry; reconcile on-chain first.", e.details);
  } else {
    throw e;
  }
}
```

Dry run (reports price and network, never signs): `new SafePayer({ ..., dryRun: true })`.

## Coming in an upcoming update (not live yet)

These features are built and QA-checked but are **not live** on https://x402route.com yet. They will be announced here when deployed:

- **`/leaderboard`**: a public ranking of providers by live status, trust, partners and networks.
- **Optional signed `/preflight` receipts**: Ed25519-signed receipts on free `/preflight` answers, off by default, verifiable offline against `/.well-known/jwks.json` once enabled. A receipt attests what the router had stored at signing time, not a live probe.

## Other ways to run it

The repo also contains a Python stdio/HTTP MCP server under `mcp-server/` (uvx, Docker or source). It exposes an older, smaller tool set; for the full 11-tool hosted server use `npx -y x402-mcp-router` or `https://x402route.com/mcp`.

Examples: [`examples/`](examples) and the [Starter Kit](examples/starter-kit).

## Trust and transparency

- Public status: [/status](https://x402route.com/status) (uptime, crawl freshness, settled payments with explorer links)
- Evidence report: [/evidence/report](https://x402route.com/evidence/report?format=html)
- Discovery: [/.well-known/x402](https://x402route.com/.well-known/x402), [/openapi.json](https://x402route.com/openapi.json), [/llms.txt](https://x402route.com/llms.txt)

## Payments

x402 v2 in USDC. The v2 payment requirements list Base, Solana, Polygon, Arbitrum, Avalanche, Sei, X Layer, Monad and World Chain.

## License

MIT (c) Cameron Duff
