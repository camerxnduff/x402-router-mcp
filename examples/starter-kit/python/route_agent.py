"""X402 Router starter (Python 3.10+, httpx).

Flow an agent should follow before paying any x402 endpoint:
  1. GET  /search?q=...       free: candidate LIVE endpoints, most reliable first
  2. GET  /preflight?url=...  free: pass / warn / fail / unknown verdict for one endpoint
  3. POST /route/paid         free trial (header X-402-Trial: <your wallet>, 3 per wallet per day),
                              then 0.01 USDC per call via x402 (PAYMENT-SIGNATURE header)

Default run = free calls + the free trial only. Nothing is signed or charged.
Paid mode is opt-in: PAY=1 EVM_PRIVATE_KEY=0x... python route_agent.py "weather"
(the wallet needs a little USDC on Base; no ETH needed).

  pip install -r requirements.txt
  WALLET=0xYourWallet python route_agent.py "weather"
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
from typing import Any

import httpx

ROUTER = os.environ.get("X402_ROUTER_URL", "https://router-production-ab89.up.railway.app").rstrip("/")
TIMEOUT = 30.0


def search(client: httpx.Client, q: str, chain: str | None = None, max_price: float | None = None,
           category: str | None = None, limit: int = 5) -> dict[str, Any]:
    """Free search of LIVE x402 endpoints. Query params: q, chain, category, max_price, limit, agent."""
    params = {k: v for k, v in {"q": q, "chain": chain, "max_price": max_price,
                                "category": category, "limit": limit}.items() if v is not None}
    r = client.get(f"{ROUTER}/search", params=params)
    r.raise_for_status()
    return r.json()


def preflight(client: httpx.Client, url: str) -> dict[str, Any]:
    """Free pre-pay check for one endpoint. Query param: url.
    Returns verdict (pass | warn | fail | unknown), can_pay, reasons, trust grade, price and more.
    Built from the router's stored probe data; this call does not contact the endpoint."""
    r = client.get(f"{ROUTER}/preflight", params={"url": url})
    r.raise_for_status()
    return r.json()


def route_trial(client: httpx.Client, wallet: str, filters: dict[str, Any]) -> dict[str, Any]:
    """Free trial of /route/paid: header 'X-402-Trial: <wallet address>' (EVM 0x... or Solana base58).
    3 per wallet and per IP per UTC day; same full ranked answer as a paid call.
    When the trial is used up the router returns the normal HTTP 402."""
    r = client.post(f"{ROUTER}/route/paid", json=filters, headers={"X-402-Trial": wallet})
    remaining = r.headers.get("X-402-Trial-Remaining")
    if r.status_code == 402:
        return {"trial_used_up": True, "remaining": remaining}
    r.raise_for_status()
    return {"trial_used_up": False, "remaining": remaining, **r.json()}


async def route_paid(filters: dict[str, Any], private_key: str) -> dict[str, Any]:
    """Payment hook: pay POST /route/paid (0.01 USDC = 10000 atomic units, USDC on Base eip155:8453).

    The x402 client does the protocol for you:
      POST -> HTTP 402 with the PAYMENT-REQUIRED header (x402 v2, accepts[] on 9 networks)
      -> sign a gasless EIP-3009 USDC authorization for the Base entry
      -> retry the same POST with 'PAYMENT-SIGNATURE: base64(PaymentPayload)'
      -> HTTP 200 with the answer and a PAYMENT-RESPONSE header (settlement receipt).
    """
    from eth_account import Account
    from x402 import x402Client
    from x402.http.clients import x402HttpxClient
    from x402.mechanisms.evm import EthAccountSigner
    from x402.mechanisms.evm.exact.register import register_exact_evm_client

    x402_client = x402Client()
    register_exact_evm_client(x402_client, EthAccountSigner(Account.from_key(private_key)))
    async with x402HttpxClient(x402_client) as http:
        r = await http.post(f"{ROUTER}/route/paid", json=filters)
        await r.aread()
        r.raise_for_status()
        receipt = r.headers.get("PAYMENT-RESPONSE")
        return {"receipt_header": receipt, **r.json()}


def main() -> None:
    q = " ".join(sys.argv[1:]) or "weather"
    chain = os.environ.get("CHAIN", "Base")
    filters = {"q": q, "chain": chain}

    with httpx.Client(timeout=TIMEOUT, headers={"accept": "application/json"}) as client:
        # 1. Free search
        found = search(client, q, chain=chain, limit=5)
        candidates = found.get("endpoints", [])
        print(f"search {q!r} on {chain}: {found.get('total_matches')} LIVE matches")
        for e in candidates:
            grade = (e.get("trust") or {}).get("grade", "?")
            print(f"  - {e.get('name') or e['url']}  {e.get('price_usdc')} USDC  trust {grade}  {e['url']}")

        # 2. Free preflight of each candidate; keep the first that passes
        pick = None
        for e in candidates:
            pf = preflight(client, e["url"])
            print(f"preflight {pf.get('verdict', '?').upper()}  can_pay={pf.get('can_pay')}  {e['url']}  "
                  f"{'; '.join(pf.get('reasons') or [])}")
            if pick is None and pf.get("verdict") == "pass" and pf.get("can_pay"):
                pick = e
        print(f"preflight pick: {pick['url']}" if pick else "no candidate passed preflight; let /route/paid choose")

        # 3a. Paid route (opt-in)
        if os.environ.get("PAY") == "1":
            key = os.environ.get("EVM_PRIVATE_KEY")
            if not key:
                sys.exit("PAY=1 needs EVM_PRIVATE_KEY")
            out = asyncio.run(route_paid(filters, key))
            print("paid route best:", json.dumps(out.get("best"), indent=1))
            return

        # 3b. Free trial
        wallet = os.environ.get("WALLET")
        if not wallet:
            print("set WALLET=<your wallet address> for a free trial call of /route/paid, or PAY=1 to pay 0.01 USDC")
            return
        trial = route_trial(client, wallet, filters)
        if trial["trial_used_up"]:
            print(f"free trial used up for today (X-402-Trial-Remaining: {trial['remaining']}). Pay 0.01 USDC with PAY=1.")
            return
        print(f"trial calls left today: {trial['remaining']}")
        print("route best:", json.dumps(trial.get("best"), indent=1))


if __name__ == "__main__":
    main()
