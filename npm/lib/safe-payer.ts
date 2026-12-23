/**
 * x402-safe-payer: a small, dependency-free client for paying x402route.com (https://x402route.com/route/paid,
 * https://x402route.com/check/paid) and the endpoints it recommends, with safety checks BEFORE anything is signed.
 *
 * Runs in Node 18+, Bun, Deno and modern browsers (global fetch, atob/btoa; WebCrypto is loaded from node:crypto
 * on Node 18, where globalThis.crypto is not defined inside modules). No runtime dependencies.
 * Signing is delegated to a caller-supplied `signer` callback (for example an @x402/evm exact client), so this
 * module never holds a private key.
 *
 * Safety invariants (checked before the signer is called unless noted):
 *  - per-call cap plus rolling session / daily caps, integer micro-USDC arithmetic; dry-run never signs
 *  - refuses permit2 offers, offers naming extra.splits / split payees, non-"exact" schemes, unexpected assets
 *  - refuses a payTo that differs from the pinned router receiver (router calls) or from the payTo the router recorded
 *  - refuses an authorization window longer than 3600 s (maxTimeoutSeconds, and validBefore - validAfter after signing)
 *  - follows redirects by hand and only on the same origin; a cross-origin redirect is refused
 *  - 30 s SHA-256 dedup of identical requests (completed results reused, concurrent duplicates share one payment)
 *  - honours the router's three-state payment_diagnostic.charged: "unknown" (payment_in_doubt) locks the request
 *  - never caches or pre-signs Solana payments (a Solana transaction carries a recent blockhash that expires in ~60-90 s)
 */

// Node 18 compatibility: globalThis.crypto is missing inside Node 18 modules (unflagged only from Node 19).
// sha256hex() loads the built-in WebCrypto from node:crypto on first use there. Done lazily (no top-level await)
// so CommonJS callers can still require() this ESM module on Node versions that support require(esm).
let webCryptoReady: Promise<void> | null = null;
function ensureWebCrypto(): Promise<void> {
  if (typeof globalThis.crypto !== "undefined") return Promise.resolve();
  const nodeProc = (globalThis as { process?: { versions?: { node?: string } } }).process;
  if (!nodeProc?.versions?.node) return Promise.resolve();
  if (!webCryptoReady) {
    // Variable specifier keeps the Node built-in invisible to browser bundlers and to tsc without @types/node.
    const nodeCryptoModule = "node:crypto";
    webCryptoReady = import(nodeCryptoModule).then((m: { webcrypto: Crypto }) => {
      if (typeof globalThis.crypto === "undefined") {
        Object.defineProperty(globalThis, "crypto", { value: m.webcrypto, configurable: true, writable: true });
      }
    });
  }
  return webCryptoReady;
}

export const ROUTER_ORIGIN = "https://x402route.com";
export const MAX_AUTHORIZATION_SECONDS = 3600;
export const DEDUP_TTL_MS = 30_000;
export const MAX_FALLBACKS = 4;

/** Router receivers and USDC assets per network, as advertised by https://x402route.com/route/paid (Dec 2026). */
export const ROUTER_PAYEES: Readonly<Record<string, { payTo: string; asset: string }>> = {
  "eip155:8453": { payTo: "0x4a1ae0abcd9a6fc7bbcc2a51fa4bb1d6af1b76cc", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" },
  "eip155:137": { payTo: "0x4a1ae0abcd9a6fc7bbcc2a51fa4bb1d6af1b76cc", asset: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359" },
  "eip155:42161": { payTo: "0x4a1ae0abcd9a6fc7bbcc2a51fa4bb1d6af1b76cc", asset: "0xaf88d065e77c8cc2239327c5edb3a432268e5831" },
  "eip155:43114": { payTo: "0x4a1ae0abcd9a6fc7bbcc2a51fa4bb1d6af1b76cc", asset: "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e" },
  "eip155:1329": { payTo: "0x4a1ae0abcd9a6fc7bbcc2a51fa4bb1d6af1b76cc", asset: "0xe15fc38f6d8c56af07bbcbe3baf5708a2bf42392" },
  "eip155:196": { payTo: "0x4a1ae0abcd9a6fc7bbcc2a51fa4bb1d6af1b76cc", asset: "0xb6ceceab302e2e4948951ee7843fc24e92933061" },
  "eip155:143": { payTo: "0x4a1ae0abcd9a6fc7bbcc2a51fa4bb1d6af1b76cc", asset: "0x754704bc059f8c67012fed69bc8a327a5aafb603" },
  "eip155:480": { payTo: "0x4a1ae0abcd9a6fc7bbcc2a51fa4bb1d6af1b76cc", asset: "0x79a02482a880bce3f13e09da970dc34db4cd24d1" },
  "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp": { payTo: "7F9nMqE3Bipa7RAgYykxWETRCrixWJLyDHKbZNdv9XEK", asset: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
};

export type Accept = {
  scheme?: unknown; network?: unknown; amount?: unknown; maxAmountRequired?: unknown; asset?: unknown; payTo?: unknown;
  maxTimeoutSeconds?: unknown; extra?: unknown; [k: string]: unknown;
};
export type PaymentRequired = { x402Version?: number; accepts?: Accept[]; error?: unknown; resource?: unknown; [k: string]: unknown };
export type SignerContext = { url: string; method: string; paymentRequired: PaymentRequired; accept: Accept };
/** Return the PAYMENT-SIGNATURE header value, base64(JSON PaymentPayload), for the given accepts[] entry. */
export type Signer = (ctx: SignerContext) => Promise<string>;
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type Pin = "router" | { payTo?: string | null; asset?: string | null };

export type SafePayerOptions = {
  signer: Signer;
  fetch?: FetchLike;
  routerOrigin?: string;
  /** Networks the client may pay on, in preference order. Default: every advertised offer, Base first as listed. */
  networks?: string[];
  /** Per-call cap in USD (USDC). Default 0.05. */
  maxPerCallUsd?: number | string;
  /** Rolling 24 h cap in USD. Default: none. */
  dailyCapUsd?: number | string;
  /** Session cap in USD (since this client was created). Default: none. */
  sessionCapUsd?: number | string;
  /** Never sign; report what would be paid. */
  dryRun?: boolean;
  /** Pin candidate payTo to the payTo the router recorded. Default true. */
  pinCandidatePayTo?: boolean;
  now?: () => number;
};

export class SafePayerError extends Error {
  code: string;
  details: Record<string, unknown>;
  constructor(code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "SafePayerError";
    this.code = code;
    this.details = details;
  }
}

// ---------------- amounts: integer micro-USDC ----------------
export function usdToMicro(v: number | string): bigint {
  const s = typeof v === "number" ? v.toFixed(6) : String(v).trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,6})?$/.test(s)) throw new SafePayerError("bad_amount", `invalid USD amount: ${String(v).slice(0, 32)}`);
  const [i, f = ""] = s.split(".");
  return BigInt(i) * 1_000_000n + BigInt((f + "000000").slice(0, 6));
}
function atomicToMicro(v: unknown): bigint | null {
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
  if (typeof v === "string" && /^\d{1,30}$/.test(v.trim())) return BigInt(v.trim());
  return null;
}
export function microToUsd(m: bigint): string {
  const i = m / 1_000_000n, f = (m % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return f ? `${i}.${f}` : `${i}`;
}

// ---------------- base64 helpers (isomorphic) ----------------
function b64decode(s: string): string {
  let t = s.trim().replace(/-/g, "+").replace(/_/g, "/");
  t += "=".repeat((4 - (t.length % 4)) % 4);
  const bin = atob(t);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
export function encodePaymentPayload(o: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(o));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
async function sha256hex(s: string): Promise<string> {
  await ensureWebCrypto();
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) out[k] = canonical((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

// ---------------- payment terms checks ----------------
const sameAddr = (a: unknown, b: unknown) =>
  typeof a === "string" && typeof b === "string" && (a.startsWith("0x") || b.startsWith("0x") ? a.toLowerCase() === b.toLowerCase() : a === b);
export function isSolana(network: unknown): boolean {
  return typeof network === "string" && (network === "solana" || network.startsWith("solana:"));
}

/** Why an accepts[] entry must not be signed, or null when it is acceptable. `pin` = expected payTo / asset. */
export function refuseReason(a: Accept, pin?: { payTo?: string | null; asset?: string | null }): string | null {
  if (!a || typeof a !== "object") return "unreadable_offer";
  const extra = a.extra && typeof a.extra === "object" ? (a.extra as Record<string, unknown>) : {};
  const scheme = typeof a.scheme === "string" ? a.scheme.toLowerCase() : "";
  const method = typeof extra.assetTransferMethod === "string" ? extra.assetTransferMethod.toLowerCase() : "";
  if (scheme.includes("permit2") || method === "permit2" || "permit2" in extra) return "permit2_refused";
  if (scheme !== "exact") return "unsupported_scheme";
  if (method && method !== "eip3009") return "unsupported_transfer_method";
  for (const k of ["splits", "split", "splitPayees", "split_payees", "payees", "recipients"]) {
    const v = extra[k];
    if (v === undefined || v === null) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    return "split_recipients_refused";
  }
  for (const k of ["payToList", "additionalPayees"]) if (a[k] !== undefined && a[k] !== null) return "split_recipients_refused";
  if (Array.isArray(a.payTo)) return "split_recipients_refused";
  const t = a.maxTimeoutSeconds;
  if (t !== undefined && !(typeof t === "number" && Number.isFinite(t) && t > 0 && t <= MAX_AUTHORIZATION_SECONDS)) return "authorization_window_too_long";
  if (typeof a.payTo !== "string" || !a.payTo) return "missing_pay_to";
  if (pin?.payTo && !sameAddr(a.payTo, pin.payTo)) return "unexpected_recipient";
  if (pin?.asset && !sameAddr(a.asset, pin.asset)) return "unexpected_asset";
  if (atomicToMicro(a.amount ?? a.maxAmountRequired) === null) return "unreadable_amount";
  return null;
}

/** Decode the signed payload: validBefore - validAfter <= 3600 s, and it pays the chosen payTo / amount. */
export function checkSignedPayload(header: string, accept: Accept): void {
  let p: any;
  try { p = JSON.parse(b64decode(header)); } catch { throw new SafePayerError("signer_output_invalid", "signer did not return base64 JSON"); }
  const inner = p && typeof p.payload === "object" && p.payload ? p.payload : {};
  const auth = inner.authorization && typeof inner.authorization === "object" ? inner.authorization : null;
  if (auth) {
    const vb = Number(auth.validBefore), va = Number(auth.validAfter ?? 0);
    if (!Number.isFinite(vb) || !Number.isFinite(va)) throw new SafePayerError("signed_window_unreadable", "signed authorization has no readable validity window; not sent");
    if (vb - va > MAX_AUTHORIZATION_SECONDS) throw new SafePayerError("signed_window_too_long", `signed authorization is valid for ${vb - va}s (> ${MAX_AUTHORIZATION_SECONDS}s); not sent`);
    if (auth.to !== undefined && !sameAddr(auth.to, accept.payTo)) throw new SafePayerError("signed_recipient_mismatch", "signed authorization pays a different recipient; not sent");
    const want = atomicToMicro(accept.amount ?? accept.maxAmountRequired);
    if (auth.value !== undefined && want !== null && atomicToMicro(auth.value) !== want) throw new SafePayerError("signed_amount_mismatch", "signed authorization amount differs from the offer; not sent");
  } else if (!isSolana(accept.network)) {
    throw new SafePayerError("signed_window_unreadable", "signed EVM payload has no authorization; not sent");
  }
  const acc = p && typeof p.accepted === "object" && p.accepted ? p.accepted : null;
  if (acc) {
    if (acc.payTo !== undefined && !sameAddr(acc.payTo, accept.payTo)) throw new SafePayerError("signed_recipient_mismatch", "signed payload names a different payTo; not sent");
    const ex = acc.extra && typeof acc.extra === "object" ? acc.extra : {};
    if (ex.splits !== undefined && ex.splits !== null && !(Array.isArray(ex.splits) && ex.splits.length === 0)) throw new SafePayerError("split_recipients_refused", "signed payload carries split recipients; not sent");
  }
}

// ---------------- three-state charged ----------------
export type ChargeState = false | true | "unknown";
export function chargeState(status: number, body: any): { charged: ChargeState; diagnostic: any } {
  const d = body && typeof body === "object" ? body.payment_diagnostic : undefined;
  if (status >= 200 && status < 300) return { charged: true, diagnostic: d ?? null };
  if (d && typeof d === "object") {
    if (d.charged === "unknown" || d.payment_in_doubt === true || d.retry_safe === false && d.charged !== false) return { charged: "unknown", diagnostic: d };
    if (d.charged === false) return { charged: false, diagnostic: d };
    if (d.charged === true) return { charged: true, diagnostic: d };
  }
  // Older routers (no diagnostic): a 402 / 4xx denial after a payment means it was rejected before settlement.
  if (status === 402 || status === 400 || status === 404 || status === 431) return { charged: false, diagnostic: d ?? null };
  // A payment was sent and the answer is not a clean denial (5xx, gateway error, ...): in doubt.
  return { charged: "unknown", diagnostic: d ?? null };
}

// ---------------- spend ledger ----------------
class Ledger {
  private entries: { at: number; micro: bigint }[] = [];
  private pending = 0n;
  session = 0n;
  reserve(micro: bigint, now: number, caps: { perCall: bigint; daily: bigint | null; session: bigint | null }): void {
    if (micro > caps.perCall) throw new SafePayerError("per_call_cap_exceeded", `price ${microToUsd(micro)} USDC exceeds the per-call cap ${microToUsd(caps.perCall)} USDC; nothing signed`, { price_usdc: microToUsd(micro) });
    if (caps.session !== null && this.session + this.pending + micro > caps.session)
      throw new SafePayerError("session_cap_exceeded", `session spend cap ${microToUsd(caps.session)} USDC would be exceeded; nothing signed`);
    const dayAgo = now - 86_400_000;
    this.entries = this.entries.filter((e) => e.at > dayAgo);
    const daily = this.entries.reduce((s, e) => s + e.micro, 0n);
    if (caps.daily !== null && daily + this.pending + micro > caps.daily)
      throw new SafePayerError("daily_cap_exceeded", `rolling daily spend cap ${microToUsd(caps.daily)} USDC would be exceeded; nothing signed`);
    this.pending += micro;
  }
  commit(micro: bigint, now: number): void { this.pending -= micro; this.session += micro; this.entries.push({ at: now, micro }); }
  release(micro: bigint): void { this.pending -= micro; }
}

export type PayResult = { status: number; headers: Headers; body: any; text: string; url: string; fromCache?: boolean };
type PayInit = { method?: string; body?: unknown; headers?: Record<string, string>; pin?: Pin; maxPriceUsd?: number | string };
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export class SafePayer {
  readonly opts: SafePayerOptions;
  private fetchFn: FetchLike;
  private now: () => number;
  private ledger = new Ledger();
  private done = new Map<string, { at: number; res: PayResult }>();
  private inflight = new Map<string, Promise<PayResult>>();
  private locks = new Map<string, Record<string, unknown>>();
  readonly routerOrigin: string;

  constructor(opts: SafePayerOptions) {
    if (!opts || typeof opts.signer !== "function") throw new SafePayerError("no_signer", "a signer callback is required");
    this.opts = opts;
    this.fetchFn = opts.fetch ?? ((u, i) => fetch(u, i));
    this.now = opts.now ?? (() => Date.now());
    this.routerOrigin = new URL(opts.routerOrigin ?? ROUTER_ORIGIN).origin;
  }

  get spentSessionUsd(): string { return microToUsd(this.ledger.session); }
  /** Unlock a request locked by payment_in_doubt, only after reconciling the payment on-chain. */
  unlock(key: string): void { this.locks.delete(key); }
  lockedKeys(): string[] { return [...this.locks.keys()]; }

  private caps() {
    return {
      perCall: usdToMicro(this.opts.maxPerCallUsd ?? "0.05"),
      daily: this.opts.dailyCapUsd === undefined ? null : usdToMicro(this.opts.dailyCapUsd),
      session: this.opts.sessionCapUsd === undefined ? null : usdToMicro(this.opts.sessionCapUsd),
    };
  }

  /** fetch with manual, same-origin-only redirects. */
  private async fetchSameOrigin(url: string, init: RequestInit): Promise<{ res: Response; url: string }> {
    const origin = new URL(url).origin;
    let cur = url;
    let curInit: RequestInit = { ...init };
    for (let hop = 0; ; hop++) {
      const res = await this.fetchFn(cur, { ...curInit, redirect: "manual" });
      const loc = res.headers.get("location");
      if (!REDIRECTS.has(res.status) || !loc) return { res, url: cur };
      const target = new URL(loc, cur);
      const h0 = new Headers(curInit.headers);
      const carriesPayment = h0.has("payment-signature") || h0.has("x-payment");
      if (target.origin !== origin) {
        try { await res.body?.cancel(); } catch { /* ignore */ }
        throw new SafePayerError("cross_origin_redirect_refused", `refused a redirect from ${origin} to ${target.origin}`,
          { payment_header_sent: carriesPayment, charged: carriesPayment ? "unknown" : false });
      }
      if (hop >= 5) throw new SafePayerError("too_many_redirects", "too many redirects", { charged: carriesPayment ? "unknown" : false });
      try { await res.body?.cancel(); } catch { /* ignore */ }
      const toGet = res.status === 303 || ((res.status === 301 || res.status === 302) && (curInit.method ?? "GET").toUpperCase() === "POST");
      if (toGet) {
        const h = new Headers(curInit.headers);
        h.delete("content-type"); h.delete("payment-signature"); h.delete("x-payment");
        curInit = { method: "GET", headers: h };
      }
      cur = target.href;
    }
  }

  private async read(res: Response, url: string): Promise<PayResult> {
    const text = await res.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, headers: res.headers, body, text, url };
  }

  private parse402(r: PayResult): PaymentRequired {
    const h = r.headers.get("payment-required");
    if (h) { try { const pr = JSON.parse(b64decode(h)); if (pr && Array.isArray(pr.accepts)) return pr; } catch { /* fall back to body */ } }
    if (r.body && Array.isArray(r.body.accepts)) return r.body as PaymentRequired;
    throw new SafePayerError("unreadable_402", "402 response has no readable accepts[]");
  }

  private pickAccept(pr: PaymentRequired, pinFor: (a: Accept) => { payTo?: string | null; asset?: string | null } | undefined, maxMicro?: bigint): Accept {
    const accepts = Array.isArray(pr.accepts) ? pr.accepts : [];
    const refused: Record<string, string> = {};
    let sorted = accepts;
    if (this.opts.networks) {
      const order = this.opts.networks;
      sorted = accepts.filter((a) => order.includes(String(a.network)))
        .sort((a, b) => order.indexOf(String(a.network)) - order.indexOf(String(b.network)));
    }
    let sawOverMax = false;
    for (const a of sorted) {
      const net = String(a.network);
      const why = refuseReason(a, pinFor(a));
      if (why) { refused[net] = why; continue; }
      const amt = atomicToMicro(a.amount ?? a.maxAmountRequired)!;
      if (maxMicro !== undefined && amt > maxMicro) { refused[net] = "above_max_price"; sawOverMax = true; continue; }
      return a;
    }
    if (sawOverMax) throw new SafePayerError("above_max_price", "every acceptable offer is above maxPriceUsd; nothing signed", { refused });
    throw new SafePayerError("no_acceptable_offer", "no accepts[] entry passed the safety checks; nothing signed", { refused });
  }

  /**
   * Pay one x402 resource safely and return the answer.
   * pin: "router" pins the router receivers; an object pins payTo / asset; undefined accepts the endpoint's own payTo
   * (still refusing splits, permit2 and internal mismatches).
   */
  async pay(url: string, init: PayInit = {}): Promise<PayResult> {
    const method = (init.method ?? (init.body !== undefined ? "POST" : "GET")).toUpperCase();
    const bodyStr = init.body === undefined ? "" : typeof init.body === "string" ? init.body : JSON.stringify(canonical(init.body));
    const key = await sha256hex(JSON.stringify([method, url, bodyStr, init.pin ?? null]));
    if (this.locks.has(key)) throw new SafePayerError("payment_in_doubt_locked",
      "a previous payment for this identical request is in doubt (charged: unknown). Do NOT retry; reconcile first, then unlock(key).",
      { key, ...this.locks.get(key)! });
    const hit = this.done.get(key);
    if (hit && this.now() - hit.at <= DEDUP_TTL_MS) return { ...hit.res, fromCache: true };
    const running = this.inflight.get(key);
    if (running) {
      try { return { ...(await running), fromCache: true }; }
      catch (e) {
        if (this.locks.has(key)) throw new SafePayerError("payment_in_doubt_locked", "the identical in-flight request ended with payment in doubt. Do NOT retry.", { key });
        throw e;
      }
    }
    const p = this.payOnce(url, method, bodyStr, init, key).then((res) => {
      // Only the RESPONSE is cached (30 s). A signed payment is never cached or reused.
      if (res.status >= 200 && res.status < 300) this.done.set(key, { at: this.now(), res });
      return res;
    }).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  private async payOnce(url: string, method: string, bodyStr: string, init: PayInit, key: string): Promise<PayResult> {
    const baseHeaders: Record<string, string> = { accept: "application/json", ...(init.headers ?? {}) };
    if (bodyStr) baseHeaders["content-type"] = "application/json";
    const first = await this.fetchSameOrigin(url, { method, headers: baseHeaders, body: bodyStr || undefined });
    const r0 = await this.read(first.res, first.url);
    if (r0.status !== 402) {
      if (r0.status >= 200 && r0.status < 300) return r0;
      throw new SafePayerError("unexpected_status", `unpaid request answered ${r0.status}`, { status: r0.status, body: r0.body });
    }
    const pr = this.parse402(r0);
    const pinFor = (a: Accept) => {
      if (init.pin === "router") return ROUTER_PAYEES[String(a.network)] ?? { payTo: "<unknown-router-network>" };
      return typeof init.pin === "object" ? init.pin : undefined;
    };
    const maxMicro = init.maxPriceUsd !== undefined ? usdToMicro(init.maxPriceUsd) : undefined;
    const accept = this.pickAccept(pr, pinFor, maxMicro);
    const price = atomicToMicro(accept.amount ?? accept.maxAmountRequired)!;
    if (this.opts.dryRun) throw new SafePayerError("dry_run", `dry run: would pay ${microToUsd(price)} USDC on ${String(accept.network)}; nothing signed`,
      { dry_run: true, price_usdc: microToUsd(price), network: accept.network, payTo: accept.payTo, signed: false });
    this.ledger.reserve(price, this.now(), this.caps());   // budget errors are raised BEFORE signing
    let header: string;
    try {
      header = await this.opts.signer({ url: first.url, method, paymentRequired: pr, accept });
      if (typeof header !== "string" || !header) throw new SafePayerError("signer_output_invalid", "signer returned no header");
      checkSignedPayload(header, accept);
    } catch (e) {
      this.ledger.release(price);
      throw e;
    }
    // Signed immediately before sending and never stored: a Solana transaction's blockhash expires in ~60-90 s.
    let paid: PayResult;
    try {
      const res = await this.fetchSameOrigin(first.url, { method, headers: { ...baseHeaders, "payment-signature": header }, body: bodyStr || undefined });
      paid = await this.read(res.res, res.url);
    } catch (e) {
      this.ledger.commit(price, this.now());   // conservative: count an in-doubt payment against the caps
      const info = { charged: "unknown", payment_in_doubt: true, retry_safe: false, cause: e instanceof SafePayerError ? e.code : "network_error" };
      this.locks.set(key, info);
      throw new SafePayerError("payment_in_doubt", "the paid request failed after the payment was sent; it may have been charged. Do NOT retry.", info);
    }
    if (paid.status >= 200 && paid.status < 300) { this.ledger.commit(price, this.now()); return paid; }
    const { charged, diagnostic } = chargeState(paid.status, paid.body);
    if (charged === "unknown" || charged === true) {
      this.ledger.commit(price, this.now());
      if (charged === true) throw new SafePayerError("charged_but_no_result", `the server says the payment was charged but answered ${paid.status}. Do NOT pay again.`,
        { status: paid.status, charged: true, diagnostic });
      const info = { charged: "unknown", payment_in_doubt: true, retry_safe: false, status: paid.status, diagnostic };
      this.locks.set(key, info);
      throw new SafePayerError("payment_in_doubt", "payment outcome unknown (charged: unknown). Do NOT retry or pay again; reconcile first.", info);
    }
    this.ledger.release(price);
    throw new SafePayerError("payment_rejected", `payment rejected with ${paid.status}; not charged`, { status: paid.status, charged: false, diagnostic, body: paid.body });
  }

  /** Pay the router for a live-checked pick: POST /route/paid (0.01 USDC). */
  async routePaid(params: Record<string, unknown> = {}): Promise<any> {
    return (await this.pay(this.routerOrigin + "/route/paid", { method: "POST", body: params, pin: "router" })).body;
  }

  /** Pay the router for a live endpoint check: GET /check/paid?url=... (0.002 USDC). */
  async checkPaid(endpointUrl: string): Promise<any> {
    return (await this.pay(this.routerOrigin + "/check/paid?url=" + encodeURIComponent(endpointUrl), { method: "GET", pin: "router" })).body;
  }

  /**
   * Ask the router for the best pick, then call best and, if it fails WITHOUT payment doubt, up to 4 fallbacks in order.
   * Stops immediately on payment_in_doubt. Candidate payments are capped by maxCandidatePriceUsd and pinned to the
   * payTo the router recorded for that candidate when it is known.
   */
  async routeAndCall(params: Record<string, unknown> = {}, call: { method?: string; body?: unknown; maxCandidatePriceUsd?: number | string } = {}):
    Promise<{ candidate: any; index: number; result: any; attempts: any[]; route: any }> {
    const route = await this.routePaid(params);
    const fbs = Array.isArray(route?.fallbacks) ? route.fallbacks.slice(0, MAX_FALLBACKS) : [];
    const cands = [route?.best, ...fbs].filter((c) => c && typeof c.url === "string");
    const attempts: any[] = [];
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      const recorded = typeof c.pay_to === "string" ? c.pay_to : typeof c.pay?.pay_to === "string" ? c.pay.pay_to : null;
      const pin = this.opts.pinCandidatePayTo === false || !recorded ? undefined : { payTo: recorded };
      try {
        const r = await this.pay(c.url, { method: call.method ?? (typeof c.method === "string" ? c.method : "GET"), body: call.body, pin, maxPriceUsd: call.maxCandidatePriceUsd });
        return { candidate: c, index: i, result: r.body ?? r.text, attempts, route };
      } catch (e) {
        const err = e as SafePayerError;
        attempts.push({ url: c.url, code: err.code ?? "error", charged: err.details?.charged ?? false });
        const code = String(err.code ?? "");
        if (code === "payment_in_doubt" || code === "payment_in_doubt_locked" || code === "charged_but_no_result") throw err;
        if (code === "cross_origin_redirect_refused" && err.details?.payment_header_sent) throw err;
        if (code === "dry_run" || code.endsWith("cap_exceeded")) throw err;
      }
    }
    throw new SafePayerError("all_candidates_failed", "best and all fallbacks failed without a successful paid answer", { attempts });
  }
}
