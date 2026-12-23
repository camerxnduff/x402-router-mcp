# Changelog

All notable changes to `x402-mcp-router`.

## 0.1.3 - 2026-12-23 (staged, not yet published)

- README: states that this is the official package for https://x402route.com, published by Cameron Duff, and that x402route.com is not affiliated with similarly named single-vendor routers. Adds copy-paste setup for Codex and OpenClaw.
- README: adds guidance for failed payments using the three-state `payment_diagnostic.charged` (`false`, `"unknown"`, `true`), including `payment_in_doubt` / `do_not_retry`: do not retry automatically when the outcome is unknown. Note: the `"unknown"` state is part of a staged router update and may not be live yet; the guidance is safe either way.
- Adds optional export `x402-mcp-router/safe-payer`: a zero-dependency safe payment client (spend caps, offer checks, recipient pinning, same-origin redirects, dedup, three-state `charged` handling, Solana-safe signing, fallbacks). Compiled JavaScript (`lib/safe-payer.js`), TypeScript types (`lib/safe-payer.d.ts`) and source (`lib/safe-payer.ts`) are included. It is not loaded by the bridge. One small addition to the staged source: on Node 18, where `globalThis.crypto` is not defined inside modules, the helper loads the built-in WebCrypto from `node:crypto` on first use, so it works on Node.js 18+. The helper is an ES module: use `import` (or `await import()` from CommonJS); `require()` works only on Node versions that support `require(esm)` (20.19+ / 22.12+).
- `package.json`: homepage changed from `https://x402route.com/integrations/mcp` to `https://x402route.com`; description now leads with "Official x402 Router MCP for x402route.com"; discovery keywords added (`x402route`, `x402-mcp-router`, `x402-discovery`, `api-discovery`, `preflight`, `ai-agent`, `claude-code`, `claude-desktop`, `codex`, `openclaw`, `langchain`, `safe-payer`); `repository.directory` set to `npm`; `exports` added for `./safe-payer` and `./package.json`.
- Adds this CHANGELOG.
- Unchanged: the stdio bridge `bin/cli.js` is byte-identical to 0.1.2. The default endpoint is still `https://x402route.com/mcp`, and `--url` / `X402_ROUTER_URL` still override it. No runtime dependencies. Node.js >= 18.

## 0.1.2 - 2026-12-21

- Added `mcpName` `io.github.camerxnduff/x402-router` for MCP Registry ownership verification; pointed at https://x402route.com.
