#!/usr/bin/env node
// x402-mcp-router: thin stdio <-> Streamable HTTP bridge for the x402 Router MCP server.
// Reads newline-delimited JSON-RPC from stdin, POSTs each message to the remote /mcp
// endpoint, and writes JSON responses to stdout. Holds no keys and adds no payment
// headers; it forwards exactly what the MCP client sends.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const DEFAULT_URL = "https://x402route.com/mcp";
const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

function usage() {
  return `x402-mcp-router ${VERSION} - stdio bridge to the x402 Router remote MCP server

Usage: npx -y x402-mcp-router [--url <mcp-url>]

Options:
  --url <url>     Remote MCP endpoint (default: ${DEFAULT_URL})
  -h, --help      Show this help
  -v, --version   Print version

Environment:
  X402_ROUTER_URL          Same as --url (the flag wins)
  X402_ROUTER_TIMEOUT_MS   Per-request timeout in ms (default: 120000)
  X402_ROUTER_DEBUG        Set to 1 to log forwarded methods to stderr
`;
}

function fail(msg) {
  process.stderr.write(`x402-mcp-router: ${msg}\n`);
  process.exit(2);
}

let urlArg;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "-h" || a === "--help") { process.stdout.write(usage()); process.exit(0); }
  if (a === "-v" || a === "--version") { process.stdout.write(VERSION + "\n"); process.exit(0); }
  if (a === "--url") { urlArg = argv[++i]; if (!urlArg) fail("--url needs a value"); continue; }
  if (a.startsWith("--url=")) { urlArg = a.slice(6); continue; }
  fail(`unknown argument: ${a}`);
}

const target = urlArg || process.env.X402_ROUTER_URL || DEFAULT_URL;
try {
  const u = new URL(target);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("protocol");
} catch {
  fail(`invalid MCP URL: ${target}`);
}
const TIMEOUT_MS = Number(process.env.X402_ROUTER_TIMEOUT_MS) || 120000;
const DEBUG = process.env.X402_ROUTER_DEBUG === "1";
const log = (...a) => { if (DEBUG) process.stderr.write("[x402-mcp-router] " + a.join(" ") + "\n"); };

let sessionId = null;
let protocolVersion = null;
const pending = new Set();

function writeOut(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

function isRequest(m) {
  return m && typeof m === "object" && !Array.isArray(m) && typeof m.method === "string" && m.id !== undefined && m.id !== null;
}

function errorFor(msg, code, message) {
  if (Array.isArray(msg)) {
    for (const m of msg) errorFor(m, code, message);
  } else if (isRequest(msg)) {
    writeOut({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
  }
}

function parseSSE(text) {
  // Collect JSON payloads from "data:" lines of each SSE event.
  const out = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
    if (!data) continue;
    try { out.push(JSON.parse(data)); } catch { /* ignore non-JSON events */ }
  }
  return out;
}

async function forward(msg) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "user-agent": `x402-mcp-router/${VERSION} (npx stdio bridge)`,
  };
  if (sessionId) headers["mcp-session-id"] = sessionId;
  if (protocolVersion) headers["mcp-protocol-version"] = protocolVersion;
  log("->", Array.isArray(msg) ? msg.map((m) => m?.method).join(",") : msg?.method ?? "(response)");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res, text;
  try {
    res = await fetch(target, { method: "POST", headers, body: JSON.stringify(msg), signal: ctrl.signal });
    text = await res.text();
  } catch (e) {
    const why = e?.name === "AbortError" ? `timed out after ${TIMEOUT_MS} ms` : (e?.cause?.code || e?.message || String(e));
    errorFor(msg, -32000, `x402 Router MCP unreachable (${why})`);
    return;
  } finally {
    clearTimeout(timer);
  }

  const sid = res.headers.get("mcp-session-id");
  if (sid) sessionId = sid;

  if (res.status === 202 || res.status === 204 || !text.trim()) {
    if (res.status >= 400) errorFor(msg, -32000, `x402 Router MCP returned HTTP ${res.status}`);
    return;
  }

  const ct = res.headers.get("content-type") || "";
  let payloads;
  if (ct.includes("text/event-stream")) {
    payloads = parseSSE(text);
  } else {
    try { payloads = [JSON.parse(text)]; } catch { payloads = null; }
  }
  if (!payloads) {
    errorFor(msg, -32000, `x402 Router MCP returned HTTP ${res.status} with a non-JSON body`);
    return;
  }
  for (const p of payloads) {
    const items = Array.isArray(p) ? p : [p];
    for (const it of items) {
      if (it?.result?.protocolVersion && (Array.isArray(msg) ? msg : [msg]).some((m) => m?.method === "initialize")) {
        protocolVersion = it.result.protocolVersion;
      }
    }
    if (Array.isArray(p) ? p.length : p) writeOut(p);
  }
  if (!res.ok && !payloads.length) errorFor(msg, -32000, `x402 Router MCP returned HTTP ${res.status}`);
}

function track(p) {
  pending.add(p);
  p.finally(() => pending.delete(p));
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const s = line.trim();
  if (!s) return;
  let msg;
  try {
    msg = JSON.parse(s);
  } catch {
    writeOut({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  track(forward(msg).catch((e) => errorFor(msg, -32603, `bridge error: ${e?.message || e}`)));
});

let closing = false;
async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  await Promise.allSettled([...pending]);
  process.exit(code);
}
rl.on("close", () => shutdown(0));
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.stdout.on("error", (e) => { if (e.code === "EPIPE") shutdown(0); });
