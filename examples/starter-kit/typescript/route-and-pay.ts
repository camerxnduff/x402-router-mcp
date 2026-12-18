/**
 * X402 Router starter (TypeScript, Node 20+).
 *
 * Flow an agent should follow before paying any x402 endpoint:
 *   1. GET  /search?q=...            free: candidate LIVE endpoints, most reliable first
 *   2. GET  /preflight?url=...       free: pass / warn / fail / unknown verdict for one endpoint
 *   3. POST /route/paid              free trial (header X-402-Trial: <your wallet>, 3 per wallet per day),
 *                                    then 0.01 USDC per call via x402 (PAYMENT-SIGNATURE header)
 *
 * Default run = free calls + the free trial only. Nothing is signed or charged.
 * Paid mode is opt-in: set PAY=1 and EVM_PRIVATE_KEY (a wallet with a little USDC on Base; no ETH needed).
 *
 *   npm install
 *   WALLET=0xYourWallet npx tsx route-and-pay.ts "weather"
 *   PAY=1 EVM_PRIVATE_KEY=0x... npx tsx route-and-pay.ts "weather"
 */
import { x402Client, wrapFetchWithPayment, x402HTTPClient } from "@x402/fetch";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";

const ROUTER = (process.env.X402_ROUTER_URL ?? "https://router-production-ab89.up.railway.app").replace(/\/$/, "");

type SearchResult = {
  name?: string; url: string; method?: string; price_usdc?: number; reliability_pct?: number;
  chains?: string[]; networks?: string[]; trust?: { score?: number; grade?: string };
};
type SearchResponse = { total_matches: number; endpoints: SearchResult[] };
type PreflightResponse = {
  url: string; found: boolean; verdict: "pass" | "warn" | "fail" | "unknown"; can_pay: boolean;
  reasons: string[]; price_usdc?: number; chains?: string[]; trust?: { score?: number; grade?: string } | null;
};
export type RouteFilters = { q?: string; chain?: string; category?: string; max_price?: number; agent?: string };
type RoutePaidResponse = {
  tier?: string; best?: { name?: string; url: string; price_usdc?: number; pay?: Record<string, unknown> };
  fallbacks?: Array<{ url: string }>; ranked?: Array<{ url: string }>; total_matches?: number;
};

async function getJson<T>(path: string, params: Record<string, string | number | undefined>): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const res = await fetch(ROUTER + path + "?" + qs.toString(), { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error("GET " + path + " -> HTTP " + res.status);
  return (await res.json()) as T;
}

/** 1. Free search of LIVE x402 endpoints (params: q, chain, category, max_price, limit, agent). */
export function search(q: string, opts: { chain?: string; max_price?: number; limit?: number } = {}) {
  return getJson<SearchResponse>("/search", { q, chain: opts.chain, max_price: opts.max_price, limit: opts.limit ?? 5 });
}

/** 2. Free pre-pay verdict for one endpoint (param: url). Uses stored probe data; it does not call the endpoint. */
export function preflight(url: string) {
  return getJson<PreflightResponse>("/preflight", { url });
}

/**
 * 3a. Free trial of /route/paid: header "X-402-Trial: <wallet address>" (EVM 0x... or Solana base58).
 * 3 per wallet and per IP per UTC day. Returns the same full ranked answer as a paid call.
 * When the trial is used up the router answers with the normal HTTP 402.
 */
export async function routeTrial(wallet: string, filters: RouteFilters) {
  const res = await fetch(ROUTER + "/route/paid", {
    method: "POST",
    headers: { "content-type": "application/json", "X-402-Trial": wallet },
    body: JSON.stringify(filters),
  });
  const remaining = res.headers.get("x-402-trial-remaining");
  if (res.status === 402) return { trialUsedUp: true, remaining, data: null as RoutePaidResponse | null };
  if (!res.ok) throw new Error("POST /route/paid (trial) -> HTTP " + res.status);
  return { trialUsedUp: false, remaining, data: (await res.json()) as RoutePaidResponse };
}

/**
 * 3b. Paid /route/paid: 0.01 USDC (10,000 atomic units) in USDC on Base, eip155:8453.
 * @x402/fetch handles the x402 flow: POST -> HTTP 402 + PAYMENT-REQUIRED header -> sign a gasless
 * EIP-3009 USDC authorization -> retry the same POST with "PAYMENT-SIGNATURE: base64(PaymentPayload)"
 * -> HTTP 200 + PAYMENT-RESPONSE header (settlement receipt).
 * Also accepted: Solana USDC and 7 other EVM chains (see solana/solana-route.ts).
 */
export async function routePaid(privateKey: string, filters: RouteFilters) {
  const client = new x402Client();
  registerExactEvmScheme(client, { signer: privateKeyToAccount(privateKey as `0x${string}`) });
  const pay = wrapFetchWithPayment(fetch, client);
  const res = await pay(ROUTER + "/route/paid", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(filters),
  });
  if (!res.ok) throw new Error("POST /route/paid (paid) -> HTTP " + res.status + ": " + (await res.text()));
  const receipt = res.headers.get("payment-response")
    ? new x402HTTPClient(client).getPaymentSettleResponse((n) => res.headers.get(n))
    : null;
  return { data: (await res.json()) as RoutePaidResponse, receipt };
}

async function main() {
  const q = process.argv.slice(2).join(" ") || "weather";
  const chain = process.env.CHAIN || "Base";

  // 1. Free search
  const found = await search(q, { chain, limit: 5 });
  console.log("search " + JSON.stringify(q) + " on " + chain + ": " + found.total_matches + " LIVE matches");
  for (const e of found.endpoints) {
    console.log("  - " + (e.name ?? e.url) + "  " + (e.price_usdc ?? "?") + " USDC  trust " + (e.trust?.grade ?? "?") + "  " + e.url);
  }

  // 2. Free preflight of the top candidates; keep the first that passes
  let pick: SearchResult | undefined;
  for (const e of found.endpoints) {
    const pf = await preflight(e.url);
    console.log("preflight " + pf.verdict.toUpperCase() + "  can_pay=" + pf.can_pay + "  " + e.url + "  " + pf.reasons.join("; "));
    if (!pick && pf.verdict === "pass" && pf.can_pay) pick = e;
  }
  console.log(pick ? "preflight pick: " + pick.url : "no candidate passed preflight; let /route/paid choose");

  const filters: RouteFilters = { q, chain };

  // 3. Paid route (opt-in) or free trial
  if (process.env.PAY === "1") {
    const key = process.env.EVM_PRIVATE_KEY;
    if (!key) throw new Error("PAY=1 needs EVM_PRIVATE_KEY");
    const { data, receipt } = await routePaid(key, filters);
    console.log("paid route best:", data.best);
    if (receipt) console.log("settlement:", receipt);
    return;
  }
  const wallet = process.env.WALLET;
  if (!wallet) {
    console.log("set WALLET=<your wallet address> for a free trial call of /route/paid, or PAY=1 to pay 0.01 USDC");
    return;
  }
  const trial = await routeTrial(wallet, filters);
  if (trial.trialUsedUp) {
    console.log("free trial used up for today (X-402-Trial-Remaining: " + trial.remaining + "). Pay 0.01 USDC with PAY=1.");
    return;
  }
  console.log("trial calls left today: " + trial.remaining);
  console.log("route best:", trial.data?.best);
}

main().catch((err) => { console.error(err); process.exit(1); });
