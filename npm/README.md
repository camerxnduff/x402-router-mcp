# x402-mcp-router

**The official MCP package for [x402route.com](https://x402route.com)**, published by Cameron Duff (MCP Registry name `io.github.camerxnduff/x402-router`). x402route.com is not affiliated with similarly named single-vendor routers or with npm packages whose names use the same words in a different order. To check you have the right one, confirm the package is `x402-mcp-router` and its homepage is https://x402route.com.

Run the x402 Router MCP server over **stdio** with one command:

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

**Codex**: add to `~/.codex/config.toml` (or run `codex mcp add x402-router -- npx -y x402-mcp-router`):
```toml
[mcp_servers.x402-router]
command = "npx"
args = ["-y", "x402-mcp-router"]
```

**OpenClaw**: register it as a stdio MCP server with your OpenClaw version's MCP server settings, using command `npx` and args `-y x402-mcp-router`. If your agent can call HTTP directly, it can use the hosted endpoint `https://x402route.com/mcp` instead, with no install.

On Windows, use `"command": "cmd", "args": ["/c", "npx", "-y", "x402-mcp-router"]` if `npx` isn't found.

Hosts that support remote MCP directly (Cursor, Windsurf, Claude Code with `--transport http`) can also point straight at `https://x402route.com/mcp`. Claude Code, Cursor and Codex can be set up in one line with `curl -fsSL https://x402route.com/install.sh | bash` (add `-s -- --dry-run` to preview).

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

## If a payment fails: read `charged` before retrying

When a submitted payment is not accepted, the router answers with `payment_help` and `payment_diagnostic` (MCP paid tools put the same object in the payment-required response). Check `payment_diagnostic.charged` before any retry:

| `charged` | Meaning | What to do |
| --- | --- | --- |
| `false` | Nothing was charged. | Fix the problem using `fix_hint` (malformed header, wrong network, wrong amount, wrong receiver, expired authorization) and retry only if `retryable` is true. |
| `"unknown"` | The settlement result is in doubt: the payment may or may not have gone through. The response also sets `payment_in_doubt: true`, `retry_safe: false` and a `do_not_retry` hint. | **Do not retry or pay again automatically.** Check the paying wallet and the `PAYMENT-RESPONSE` header for a settlement, and ask the user before any new payment. |
| `true` | A payment settled. | A failed attempt does not normally report this; treat it as paid and do not pay again. |

Treat any `charged` value other than `false` the same way as `"unknown"`. A timeout, dropped connection or 5xx after a payment was sent should also be treated as in doubt.

## Optional helper: `x402-mcp-router/safe-payer`

Version 0.1.3 adds an optional, zero-dependency client for paying `https://x402route.com/route/paid` (0.01 USDC) and `https://x402route.com/check/paid` (0.002 USDC), then calling the router's live-checked best pick and, if needed, up to 4 fallbacks. It runs safety checks **before anything is signed**. It is never loaded by the MCP bridge, holds no private key (signing is done by your own signer callback), and has no runtime dependencies. Works on Node.js 18+.

```js
import { SafePayer, SafePayerError } from "x402-mcp-router/safe-payer";

const payer = new SafePayer({
  maxPerCallUsd: "0.05",
  dailyCapUsd: "1.00",
  sessionCapUsd: "0.25",
  // Return the PAYMENT-SIGNATURE header value, base64(JSON PaymentPayload), for the chosen accepts[] entry.
  // Use your own x402 signer here (for example an @x402/evm exact client). If it returns the payload
  // object, base64-encode JSON.stringify of it (encodePaymentPayload() is exported for that).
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

What it enforces:

- **Spend caps**: per-call cap (default 0.05 USDC), optional rolling 24 h cap and session cap, integer micro-USDC arithmetic. A cap breach raises an error before the signer is called.
- **Offer checks**: refuses permit2 offers, split payees, schemes other than `exact`, transfer methods other than `eip3009`, and unexpected assets.
- **Recipient pinning**: router calls only pay the router's published receivers; candidate calls are pinned to the `payTo` the router recorded for that candidate.
- **Validity window**: refuses authorizations longer than 3600 s, and checks the signed recipient and amount.
- **Redirects**: followed by hand, same origin only. A cross-origin redirect is refused.
- **Dedup**: identical requests share one payment while in flight, and a successful result is reused for 30 s.
- **Three-state `charged`**: `"unknown"` (`payment_in_doubt`) locks that identical request and raises `payment_in_doubt`. Do not retry; reconcile first, then unlock with `payer.unlock(key)`.
- **Solana**: signed immediately before sending, never cached or pre-signed, because the recent blockhash expires in about 60-90 s.
- **Fallbacks**: `routeAndCall` moves on only when a candidate failed without payment doubt, and stops at once on `payment_in_doubt`.

Error codes: `per_call_cap_exceeded`, `session_cap_exceeded`, `daily_cap_exceeded`, `dry_run`, `no_acceptable_offer`, `above_max_price`, `signed_window_too_long`, `signed_recipient_mismatch`, `signed_amount_mismatch`, `split_recipients_refused`, `signer_output_invalid`, `cross_origin_redirect_refused`, `payment_rejected`, `payment_in_doubt`, `payment_in_doubt_locked`, `charged_but_no_result`, `all_candidates_failed`.

TypeScript types ship in `lib/safe-payer.d.ts`; the TypeScript source is included as `lib/safe-payer.ts`.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

MIT © Cameron Duff
