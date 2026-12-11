from __future__ import annotations

import hashlib
import hmac
import logging
import time
from typing import Optional

import httpx

from app.config import resolve_delta_credentials, settings
from app.models import (
    ExchangeAuthStatus,
    ExchangePnlSummary,
    MarginSummary,
    OrderItem,
    PositionItem,
)

logger = logging.getLogger("dashboard.delta")


def _sign_request(api_secret: str, method: str, path: str, query: str = "", body: str = "") -> tuple[str, str]:
    timestamp = str(int(time.time()))
    message = f"{method.upper()}{timestamp}{path}{query}{body}"
    signature = hmac.new(
        api_secret.encode("utf-8"),
        message.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return timestamp, signature


async def _delta_get(
    client: httpx.AsyncClient,
    api_key: str,
    api_secret: str,
    path: str,
    query: str = "",
) -> dict:
    ts, sig = _sign_request(api_secret, "GET", path, query=query)
    headers = {
        "api-key": api_key,
        "timestamp": ts,
        "signature": sig,
        "User-Agent": "trading-dashboard/1.0",
    }
    url = f"{settings.delta_base_url.rstrip('/')}{path}{query}"
    resp = await client.get(url, headers=headers)
    resp.raise_for_status()
    return resp.json()


async def fetch_delta_data() -> tuple[
    ExchangeAuthStatus,
    ExchangePnlSummary,
    Optional[MarginSummary],
    list[PositionItem],
    list[OrderItem],
]:
    api_key, api_secret = resolve_delta_credentials()
    if not api_key or not api_secret:
        logger.warning("Delta credentials missing (api_key=%s, api_secret=%s)", bool(api_key), bool(api_secret))
        return (
            ExchangeAuthStatus(
                exchange="Delta",
                status="Missing Token",
                detail="api_key or api_secret not found in configured path",
            ),
            ExchangePnlSummary(realized=0.0, unrealized=0.0, total=0.0, currency="USD"),
            None,
            [],
            [],
        )

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            pos_res = await _delta_get(client, api_key, api_secret, "/v2/positions/margined")
            ord_res = await _delta_get(client, api_key, api_secret, "/v2/orders", "?page_size=30")
            bal_res = await _delta_get(client, api_key, api_secret, "/v2/wallet/balances")
    except httpx.HTTPStatusError as exc:
        code = exc.response.status_code
        status = "Auth Error" if code in (401, 403) else "Unreachable"
        logger.error("Delta HTTP error: status=%s body=%s", code, exc.response.text[:200])
        return (
            ExchangeAuthStatus(exchange="Delta", status=status, detail=f"HTTP {code}"),
            ExchangePnlSummary(realized=0.0, unrealized=0.0, total=0.0, currency="USD"),
            None,
            [],
            [],
        )
    except Exception as exc:
        logger.exception("Delta fetch failed unexpectedly: %s", exc)
        return (
            ExchangeAuthStatus(exchange="Delta", status="Unreachable", detail=str(exc)),
            ExchangePnlSummary(realized=0.0, unrealized=0.0, total=0.0, currency="USD"),
            None,
            [],
            [],
        )

    positions: list[PositionItem] = []
    total_realized = 0.0
    total_unrealized = 0.0

    for idx, pos in enumerate(pos_res.get("result", []) or []):
        size = float(pos.get("size", 0) or 0)
        realized = float(pos.get("realized_pnl", 0) or 0)
        unrealized = float(pos.get("unrealized_pnl", 0) or 0)
        total_realized += realized
        total_unrealized += unrealized
        # Only include open (live) positions; realized PnL is already in total_realized.
        if size == 0:
            continue
        # Delta Exchange's Positions tab displays UPNL (unrealized_pnl) for open positions;
        # realized_pnl on /v2/positions/margined reflects prior partial-close / cashflow history.
        display_pnl = unrealized if size != 0 else realized

        entry_price = float(pos.get("entry_price", 0) or 0)
        mark_price = float(pos.get("mark_price", 0) or 0)
        liq_price = float(pos.get("liquidation_price", 0) or 0)
        margin = float(pos.get("margin", 0) or 0)
        pnl_pct = (display_pnl / margin * 100.0) if margin > 0 else 0.0

        positions.append(
            PositionItem(
                id=f"delta-{idx}-{pos.get('product_symbol', '')}",
                exchange="Delta",
                segment="CRYPTO",
                bot_name="Delta-Crypto",
                symbol=str(pos.get("product_symbol", "")),
                side="SHORT" if size < 0 else "LONG",
                quantity=size,
                entry_price=round(entry_price, 6),
                ltp=round(mark_price, 6),
                notional_value=round(margin if margin > 0 else entry_price * abs(size), 2),
                realized_pnl=round(realized, 2),
                unrealized_pnl=round(unrealized, 2),
                total_pnl=round(display_pnl, 2),
                pnl_pct=round(pnl_pct, 2),
                currency="USD",
                leverage=float(pos.get("leverage", 0) or 0) or None,
                mark_price=round(mark_price, 6) if mark_price else None,
                liquidation_price=round(liq_price, 6) if liq_price else None,
            )
        )

    orders: list[OrderItem] = []
    for ord_raw in ord_res.get("result", []) or []:
        state = str(ord_raw.get("state", "")).upper()
        size = float(ord_raw.get("size", 0) or 0)
        unfilled = float(ord_raw.get("unfilled_size", 0) or 0)
        orders.append(
            OrderItem(
                id=str(ord_raw.get("id", "")),
                exchange="Delta",
                segment="CRYPTO",
                symbol=str(ord_raw.get("product_symbol", "")),
                side=str(ord_raw.get("side", "buy")).upper(),  # type: ignore[arg-type]
                order_type=str(ord_raw.get("order_type", "limit_order")),
                quantity=size,
                filled_quantity=max(0.0, size - unfilled),
                price=float(ord_raw.get("limit_price") or ord_raw.get("average_fill_price") or 0),
                status=state,
                is_rejected=state in ("CANCELLED", "REJECTED"),
                status_message=str(ord_raw.get("cancellation_reason") or ""),
                timestamp=str(ord_raw.get("created_at") or ""),
            )
        )

    total_balance = 0.0
    available_balance = 0.0
    for wallet in bal_res.get("result", []) or []:
        total_balance += float(wallet.get("balance", 0) or 0)
        available_balance += float(wallet.get("available_balance", 0) or 0)

    used_balance = max(0.0, total_balance - available_balance)
    util_pct = (used_balance / total_balance * 100.0) if total_balance > 0 else 0.0

    margin_summary = MarginSummary(
        exchange="Delta",
        currency="USD",
        used=round(used_balance, 2),
        available=round(available_balance, 2),
        total=round(total_balance, 2),
        utilization_pct=round(util_pct, 1),
    )

    pnl_summary = ExchangePnlSummary(
        realized=round(total_realized, 2),
        unrealized=round(total_unrealized, 2),
        total=round(total_realized + total_unrealized, 2),
        currency="USD",
    )

    logger.debug(
        "Delta fetched: positions=%d orders=%d net_pnl=%.2f",
        len(positions),
        len(orders),
        pnl_summary.total,
    )
    return (
        ExchangeAuthStatus(exchange="Delta", status="Authenticated", detail="Connected"),
        pnl_summary,
        margin_summary,
        positions,
        orders,
    )
