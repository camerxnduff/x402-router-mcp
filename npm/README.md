# x402-mcp-router

Run the [x402 Router](https://x402route.com/integrations/mcp) MCP server over **stdio** with one command:

```bash
npx -y x402-mcp-router
```

This is a tiny, dependency-free bridge. It forwards newline-delimited JSON-RPC between your MCP client and the hosted Streamable HTTP endpoint `https://x402route.com/mcp`. Use it in any stdio-only MCP host, or anywhere you would rather launch a local command than configure a remote URL. It holds no wallet or keys and adds no headers of its own.

**What x402 Router gives your agent**

- 60,000+ live-verified x402 endpoints across 7,200+ hosts
- Payments in Base & Solana USDC
- Free `/preflight` pass / warn / fail check before you pay
- `/route/paid` for $0.01: the best pick, re-checked live, with fallbacks
- 3 free trial calls a day with the `X-402-Trial` header

## Setup

**Claude Desktop**: add to `claude_desktop_config.json` (`~/Library/Application Support/Claude/` on macOS, `%APPDATA%\Claude\` on Windows):
```json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
```

**Cursor**: add to `~/.cursor/mcp.json` (or `<project>/.cursor/mcp.json`):
```json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
```

**Windsurf**: add to `~/.codeium/windsurf/mcp_config.json`:
```json
{ "mcpServers": { "x402-router": { "command": "npx", "args": ["-y", "x402-mcp-router"] } } }
```

**Claude Code**:
```bash
claude mcp add x402-router -- npx -y x402-mcp-router
```

On Windows, use `"command": "cmd", "args": ["/c", "npx", "-y", "x402-mcp-router"]` if `npx` isn't found.

Hosts that support remote MCP directly (Cursor, Windsurf, Claude Code with `--transport http`) can also point straight at `https://x402route.com/mcp`.

## Options

| Option | Description |
| --- | --- |
| `--url <url>` | Remote MCP endpoint. Defaults to `https://x402route.com/mcp` |
| `X402_ROUTER_URL` | Same as `--url` (`--url` wins) |
| `X402_ROUTER_TIMEOUT_MS` | Per-request timeout in ms (default 120000) |
| `X402_ROUTER_DEBUG=1` | Log forwarded methods to stderr |
| `-h, --help` / `-v, --version` | Help / version |

Requires Node.js 18 or newer.

## Tools

The bridge exposes the live server's tools unchanged: `search_x402_endpoints`, `route_x402_request`, `compare_x402_endpoints`, `get_endpoint_reliability`, `preflight_x402_endpoint`, `get_x402_changes`, `search_x402_catalog`, `get_paid_route_requirements`, `get_router_stats`, `route_paid` (0.01 USDC) and `check_endpoint_paid` (0.002 USDC). Paid tools use the x402 MCP payment flow from your client; the bridge never pays on its own.

## License

MIT © Cameron Duff
