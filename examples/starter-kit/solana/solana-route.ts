/**
 * X402 Router on Solana (TypeScript, Node 20+).
 *
 * Pays POST /route/paid with Solana USDC via x402 v2 (scheme "exact").
 * Live Solana payment requirements for /route/paid (from GET /pay/first):
 *   network  solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp   (Solana mainnet)
 *   asset    EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v (USDC)
 *   payTo    7F9nMqE3Bipa7RAgYykxWETRCrixWJLyDHKbZNdv9XEK
 *   amount   10000 atomic units = 0.01 USDC
 *   extra.feePayer  the facilitator's fee payer: it pays the SOL network fee,
 *                   so your wallet only needs USDC (plus a USDC token account).
 * The client builds a partially signed SPL USDC transfer; the facilitator co-signs and settles it.
 *
 * Default run = free calls only (GET /search, GET /preflight). Nothing is signed or charged.
 * Paid mode is opt-in: PAY=1 and SOLANA_PRIVATE_KEY=<base58 secret key, the 64-byte keypair export>.
 *
 *   npm install @x402/fetch @x402/svm @solana/kit @scure/base   (run inside typescript/, or install here)
 *   npx tsx solana-route.ts "weather"
 *   PAY=1 SOLANA_PRIVATE_KEY=... npx tsx solana-route.ts "weather"
 */
import { x402Client, wrapFetchWithPayment, x402HTTPClient, type PaymentRequirements } from "@x402/fetch";
import { registerExactSvmScheme } from "@x402/svm/exact/client";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { base58 } from "@scure/base";

const ROUTER = (process.env.X402_ROUTER_URL ?? "https://router-production-ab89.up.railway.app").replace(/\/$/, "");
const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const SOLANA_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const ROUTER_SOLANA_PAY_TO = "7F9nMqE3Bipa7RAgYykxWETRCrixWJLyDHKbZNdv9XEK";

type RouteFilters = { q?: string; chain?: string; category?: string; max_price?: number; agent?: string };

/** Free: search LIVE x402 endpoints. */
export async function search(q: string, chain?: string, limit = 5) {
  const qs = new URLSearchParams({ q, limit: String(limit), ...(chain ? { chain } : {}) });
  const res = await fetch(ROUTER + "/search?" + qs);
  if (!res.ok) throw new Error("GET /search -> HTTP " + res.status);
  return (await res.json()) as { total_matches: number; endpoints: Array<{ url: string; name?: string; price_usdc?: number }> };
}

/** Free: pass / warn / fail / unknown verdict for one endpoint before paying it. */
export async function preflight(url: string) {
  const res = await fetch(ROUTER + "/preflight?" + new URLSearchParams({ url }));
  if (!res.ok) throw new Error("GET /preflight -> HTTP " + res.status);
  return (await res.json()) as { verdict: string; can_pay: boolean; reasons: string[] };
}

/** Free trial of /route/paid with header "X-402-Trial: <wallet>" (3 per wallet per UTC day). */
export async function routeTrial(wallet: string, filters: RouteFilters) {
  const res = await fetch(ROUTER + "/route/paid", {
    method: "POST",
    headers: { "content-type": "application/json", "X-402-Trial": wallet },
    body: JSON.stringify(filters),
  });
  return { status: res.status, remaining: res.headers.get("x-402-trial-remaining"), data: await res.json() };
}

/**
 * Pay /route/paid with Solana USDC.
 * @x402/fetch: POST -> 402 + PAYMENT-REQUIRED -> pick the Solana accepts[] entry -> sign the USDC transfer
 * -> retry with "PAYMENT-SIGNATURE: base64(PaymentPayload)" where payload = { transaction: "<base64>" }
 * -> 200 + PAYMENT-RESPONSE.
 * A payment policy pins the payment to the router's known Solana USDC terms, so a changed or
 * unexpected 402 can never make the wallet pay a different receiver, asset, network or amount.
 */
export async function routePaidSolana(secretKeyBase58: string, filters: RouteFilters) {
  const signer = await createKeyPairSignerFromBytes(base58.decode(secretKeyBase58));
  const client = new x402Client();
  registerExactSvmScheme(client, { signer, networks: [SOLANA_MAINNET] });
  client.registerPolicy((_version: number, accepts: PaymentRequirements[]) =>
    accepts.filter((a) =>
      a.scheme === "exact" &&
      a.network === SOLANA_MAINNET &&
      a.asset === SOLANA_USDC &&
      a.payTo === ROUTER_SOLANA_PAY_TO &&
      BigInt(a.amount) <= 10000n),
  );
  const pay = wrapFetchWithPayment(fetch, client);
  const res = await pay(ROUTER + "/route/paid", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(filters),
  });
  if (!res.ok) throw new Error("POST /route/paid (Solana) -> HTTP " + res.status + ": " + (await res.text()));
  const receipt = res.headers.get("payment-response")
    ? new x402HTTPClient(client).getPaymentSettleResponse((n) => res.headers.get(n))
    : null;
  return { data: await res.json(), receipt };
}

async function main() {
  const q = process.argv.slice(2).join(" ") || "weather";

  const found = await search(q, process.env.CHAIN, 3);
  console.log("search: " + found.total_matches + " LIVE matches");
  for (const e of found.endpoints) {
    const pf = await preflight(e.url);
    console.log("  " + pf.verdict.toUpperCase() + "  " + (e.name ?? e.url) + "  " + e.url);
  }

  if (process.env.WALLET) {
    const t = await routeTrial(process.env.WALLET, { q });
    console.log("trial HTTP " + t.status + ", calls left today: " + t.remaining);
  }

  if (process.env.PAY === "1") {
    const key = process.env.SOLANA_PRIVATE_KEY;
    if (!key) throw new Error("PAY=1 needs SOLANA_PRIVATE_KEY (base58)");
    const { data, receipt } = await routePaidSolana(key, { q });
    console.log("paid route:", (data as { best?: unknown }).best ?? data);
    if (receipt) console.log("settlement:", receipt);
  } else {
    console.log("paid Solana call skipped (set PAY=1 and SOLANA_PRIVATE_KEY to pay 0.01 USDC on Solana)");
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
