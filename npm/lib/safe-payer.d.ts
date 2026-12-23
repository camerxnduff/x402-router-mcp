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
export declare const ROUTER_ORIGIN = "https://x402route.com";
export declare const MAX_AUTHORIZATION_SECONDS = 3600;
export declare const DEDUP_TTL_MS = 30000;
export declare const MAX_FALLBACKS = 4;
/** Router receivers and USDC assets per network, as advertised by https://x402route.com/route/paid (Dec 2026). */
export declare const ROUTER_PAYEES: Readonly<Record<string, {
    payTo: string;
    asset: string;
}>>;
export type Accept = {
    scheme?: unknown;
    network?: unknown;
    amount?: unknown;
    maxAmountRequired?: unknown;
    asset?: unknown;
    payTo?: unknown;
    maxTimeoutSeconds?: unknown;
    extra?: unknown;
    [k: string]: unknown;
};
export type PaymentRequired = {
    x402Version?: number;
    accepts?: Accept[];
    error?: unknown;
    resource?: unknown;
    [k: string]: unknown;
};
export type SignerContext = {
    url: string;
    method: string;
    paymentRequired: PaymentRequired;
    accept: Accept;
};
/** Return the PAYMENT-SIGNATURE header value, base64(JSON PaymentPayload), for the given accepts[] entry. */
export type Signer = (ctx: SignerContext) => Promise<string>;
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type Pin = "router" | {
    payTo?: string | null;
    asset?: string | null;
};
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
export declare class SafePayerError extends Error {
    code: string;
    details: Record<string, unknown>;
    constructor(code: string, message: string, details?: Record<string, unknown>);
}
export declare function usdToMicro(v: number | string): bigint;
export declare function microToUsd(m: bigint): string;
export declare function encodePaymentPayload(o: unknown): string;
export declare function isSolana(network: unknown): boolean;
/** Why an accepts[] entry must not be signed, or null when it is acceptable. `pin` = expected payTo / asset. */
export declare function refuseReason(a: Accept, pin?: {
    payTo?: string | null;
    asset?: string | null;
}): string | null;
/** Decode the signed payload: validBefore - validAfter <= 3600 s, and it pays the chosen payTo / amount. */
export declare function checkSignedPayload(header: string, accept: Accept): void;
export type ChargeState = false | true | "unknown";
export declare function chargeState(status: number, body: any): {
    charged: ChargeState;
    diagnostic: any;
};
export type PayResult = {
    status: number;
    headers: Headers;
    body: any;
    text: string;
    url: string;
    fromCache?: boolean;
};
type PayInit = {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    pin?: Pin;
    maxPriceUsd?: number | string;
};
export declare class SafePayer {
    readonly opts: SafePayerOptions;
    private fetchFn;
    private now;
    private ledger;
    private done;
    private inflight;
    private locks;
    readonly routerOrigin: string;
    constructor(opts: SafePayerOptions);
    get spentSessionUsd(): string;
    /** Unlock a request locked by payment_in_doubt, only after reconciling the payment on-chain. */
    unlock(key: string): void;
    lockedKeys(): string[];
    private caps;
    /** fetch with manual, same-origin-only redirects. */
    private fetchSameOrigin;
    private read;
    private parse402;
    private pickAccept;
    /**
     * Pay one x402 resource safely and return the answer.
     * pin: "router" pins the router receivers; an object pins payTo / asset; undefined accepts the endpoint's own payTo
     * (still refusing splits, permit2 and internal mismatches).
     */
    pay(url: string, init?: PayInit): Promise<PayResult>;
    private payOnce;
    /** Pay the router for a live-checked pick: POST /route/paid (0.01 USDC). */
    routePaid(params?: Record<string, unknown>): Promise<any>;
    /** Pay the router for a live endpoint check: GET /check/paid?url=... (0.002 USDC). */
    checkPaid(endpointUrl: string): Promise<any>;
    /**
     * Ask the router for the best pick, then call best and, if it fails WITHOUT payment doubt, up to 4 fallbacks in order.
     * Stops immediately on payment_in_doubt. Candidate payments are capped by maxCandidatePriceUsd and pinned to the
     * payTo the router recorded for that candidate when it is known.
     */
    routeAndCall(params?: Record<string, unknown>, call?: {
        method?: string;
        body?: unknown;
        maxCandidatePriceUsd?: number | string;
    }): Promise<{
        candidate: any;
        index: number;
        result: any;
        attempts: any[];
        route: any;
    }>;
}
export {};
