from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

import httpx

from app.config import resolve_delta_credentials, resolve_delta_state_dir, settings
from app.models import (
    ExchangeAuthStatus,
    ExchangePnlSummary,
    MarginSummary,
    OrderItem,
    PositionItem,
)

logger = logging.getLogger("dashboard.delta")

IST = timezone(timedelta(hours=5, minutes=30))
_history_cache: tuple[float, list[dict]] = (float("-inf"), [])
# product_id -> (fetched_at, contract_value, leverage); both change rarely, so refresh every 10 min.
_spec_cache: dict[object, tuple[float, float, float]] = {}
# (product_id, size, entry_price) -> (fetched_at, entry date or None, at_least); a known entry date never changes.
_opened_cache: dict[tuple, tuple[float, Optional[str], bool]] = {}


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


async def _order_history(client: httpx.AsyncClient, api_key: str, api_secret: str) -> list[dict]:
    """Cached for 60s: it is a heavy call and shares the trading bot's rate limit. A failure keeps the last result."""
    global _history_cache
    fetched_at, rows = _history_cache
    if time.monotonic() - fetched_at < 60:
        return rows
    try:
        res = await _delta_get(client, api_key, api_secret, "/v2/orders/history", "?page_size=30")
        rows = res.get("result") or []
    except Exception as exc:
        logger.warning("Could not fetch Delta order history: %s", exc)
    _history_cache = (time.monotonic(), rows)
    return rows


async def _product_specs(
    client: httpx.AsyncClient, api_key: str, api_secret: str, orders: list[dict]
) -> dict[object, tuple[float, float]]:
    """(contract_value, leverage) per product_id, to price each order's margin. A failure caches zeros (no margin shown)."""
    for o in orders:
        pid, sym = o.get("product_id"), o.get("product_symbol")
        if pid is None or not sym or time.monotonic() - _spec_cache.get(pid, (float("-inf"),))[0] < 600:
            continue
        contract_value = leverage = 0.0
        try:
            product = (await _delta_get(client, api_key, api_secret, f"/v2/products/{sym}")).get("result") or {}
            lev = (await _delta_get(client, api_key, api_secret, f"/v2/products/{pid}/orders/leverage")).get("result") or {}
            contract_value = float(product.get("contract_value", 0) or 0)
            leverage = float(lev.get("leverage", 0) or 0)
        except Exception as exc:
            logger.warning("Could not fetch Delta product spec for %s: %s", sym, exc)
        _spec_cache[pid] = (time.monotonic(), contract_value, leverage)
    return {pid: (cv, lev) for pid, (_, cv, lev) in _spec_cache.items()}


def _ist_time(value: object) -> str:
    """Delta sends ISO-8601 or epoch microseconds; show IST in the same format as Zerodha."""
    text = str(value or "")
    try:
        if text.isdigit():
            moment = datetime.fromtimestamp(int(text) / 1_000_000, IST)
        else:
            moment = datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(IST)
    except ValueError:
        return text
    return moment.strftime("%Y-%m-%d %H:%M:%S")


def _to_order(raw: dict, contract_value: float = 0.0, leverage: float = 0.0) -> OrderItem:
    state = str(raw.get("state", "")).lower()
    size = float(raw.get("size", 0) or 0)
    unfilled = float(raw.get("unfilled_size", 0) or 0)
    filled = max(0.0, size - unfilled)
    price = float(raw.get("average_fill_price") or raw.get("limit_price") or raw.get("stop_price") or 0)
    margin = None
    # Exit / stop-loss orders (reduce_only) and cancelled ones block no margin of their own.
    if leverage > 0 and not raw.get("reduce_only") and state != "cancelled":
        margin = round(price * (filled or size) * contract_value / leverage, 2) or None
    # "pending" is a stop order waiting for its trigger; "closed" means fully filled.
    status = {"pending": "TRIGGER PENDING", "closed": "COMPLETE"}.get(state, state.upper())
    return OrderItem(
        id=str(raw.get("id", "")),
        exchange="Delta",
        segment="CRYPTO",
        symbol=str(raw.get("product_symbol", "")),
        side=str(raw.get("side", "buy")).upper(),  # type: ignore[arg-type]
        order_type=str(raw.get("order_type", "limit_order")),
        quantity=size,
        filled_quantity=filled,
        price=price,
        margin=margin,
        charges=float(raw["paid_commission"]) if filled > 0 and raw.get("paid_commission") is not None else None,
        status=status,
        # A cancelled order (e.g. an unused stop-loss) is not a rejection and must not raise the alert.
        is_rejected=state == "rejected",
        status_message=str(raw.get("cancellation_reason") or ""),
        timestamp=_ist_time(raw.get("updated_at") or raw.get("created_at")),
    )


def _opened_on(orders: list[dict], size: float) -> tuple[Optional[str], bool]:
    """(IST entry date, at_least) of an open position: undo its fills, newest first, until it was flat or reversed."""
    fills = []
    for o in orders:
        filled = float(o.get("size", 0) or 0) - float(o.get("unfilled_size", 0) or 0)
        if filled > 0:
            # updated_at, because a stop order can fill long after it was created.
            when = _ist_time(o.get("updated_at") or o.get("created_at"))
            fills.append((when, filled if o.get("side") == "buy" else -filled))
    fills.sort(key=lambda f: f[0], reverse=True)
    remaining = size
    for when, signed in fills:
        remaining -= signed
        if remaining * size <= 0:
            return when[:10], False
    return (fills[-1][0][:10], True) if fills else (None, False)


async def _opened_dates(
    client: httpx.AsyncClient, api_key: str, api_secret: str, positions: list[dict], recent: list[dict]
) -> dict[object, tuple[Optional[str], bool]]:
    """_opened_on per product_id, looked up once per position; an unknown date is retried every 10 min."""
    out: dict[object, tuple[Optional[str], bool]] = {}
    keys = set()
    for pos in positions:
        size, pid = float(pos.get("size", 0) or 0), pos.get("product_id")
        if size == 0 or pid is None:
            continue
        key = (pid, size, pos.get("entry_price"))
        keys.add(key)
        fetched_at, opened, at_least = _opened_cache.get(key, (float("-inf"), None, False))
        if opened is None and time.monotonic() - fetched_at >= 600:
            try:
                # shortcut: last 50 orders per coin; page further back if long-held positions show "+".
                res = await _delta_get(
                    client, api_key, api_secret, "/v2/orders/history", f"?product_ids={pid}&page_size=50"
                )
                # An order still partly open is only in the active list.
                rows = [o for o in recent if o.get("product_id") == pid] + (res.get("result") or [])
                opened, at_least = _opened_on(list({o.get("id"): o for o in rows}.values()), size)
            except Exception as exc:
                logger.warning("Could not find the entry date of Delta product %s: %s", pid, exc)
            _opened_cache[key] = (time.monotonic(), opened, at_least)
        out[pid] = (opened, at_least)
    for key in set(_opened_cache) - keys:
        del _opened_cache[key]
    return out


def _bot_levels(state_dir: Path, symbol: str, size: float) -> tuple[Optional[float], Optional[float], bool]:
    """(trailing stop, partial-exit price, partial exit done) the bot tracks itself (never sent to Delta),
    from the state file it rewrites every 10 min."""
    for path in state_dir.glob(f"{symbol}_*_state.json"):
        try:
            # A stale file means the bot is not running, so nothing is enforcing those levels.
            if time.time() - path.stat().st_mtime > 1800:
                continue
            state = json.loads(path.read_text(encoding="utf-8"))
            level = float(state.get("trailing_stop_level") or 0)
            done = bool(state.get("partial_exit_done"))
            # shortcut: the bot saves tp_level even with enable_partial_tp off; read that setting if it is ever disabled.
            partial = 0.0 if done else float(state.get("tp_level") or 0)
            if (level > 0 or partial > 0) and float(state.get("current_position") or 0) * size > 0:
                return level or None, partial or None, done
        except (OSError, ValueError, TypeError, AttributeError) as exc:  # e.g. read while the bot is writing
            logger.warning("Could not read bot state for %s: %s", symbol, exc)
    return None, None, False


def _find_stop(
    orders: list[dict], symbol: str, size: float, bot_stop: Optional[float] = None
) -> tuple[Optional[float], bool]:
    """(price, is trailing) of the stop-loss a position would reach first: Delta's orders or the bot's own."""
    exit_side = "buy" if size < 0 else "sell"
    stops = [
        (float(o["stop_price"]), bool(float(o.get("trail_amount") or 0)))
        for o in orders
        if o.get("product_symbol") == symbol
        and o.get("state") == "pending"
        and o.get("stop_order_type") == "stop_loss_order"
        and o.get("side") == exit_side
        and o.get("stop_price")
    ]
    if bot_stop:
        stops.append((bot_stop, True))
    # A falling price meets a long's highest stop first; a rising one meets a short's lowest.
    return (min if size < 0 else max)(stops, default=(None, False))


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
            # /v2/orders is active orders only; filled and cancelled ones live here.
            history = await _order_history(client, api_key, api_secret)
            # History wins if an order shows up in both calls (it filled between them).
            raw_orders = {o.get("id"): o for o in [*(ord_res.get("result") or []), *history]}
            # Positions carry product_id/product_symbol too: their contract_value prices the PnL at the stop.
            specs = await _product_specs(
                client, api_key, api_secret, [*raw_orders.values(), *(pos_res.get("result") or [])]
            )
            opened_dates = await _opened_dates(
                client, api_key, api_secret, pos_res.get("result") or [], list(raw_orders.values())
            )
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
    today = datetime.now(IST).date()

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
        display_pnl = unrealized

        entry_price = float(pos.get("entry_price", 0) or 0)
        mark_price = float(pos.get("mark_price", 0) or 0)
        liq_price = float(pos.get("liquidation_price", 0) or 0)
        margin = float(pos.get("margin", 0) or 0)
        pnl_pct = (display_pnl / margin * 100.0) if margin > 0 else 0.0
        symbol = str(pos.get("product_symbol", ""))
        state_dir = resolve_delta_state_dir()
        bot_stop, partial_price, partial_done = (
            _bot_levels(state_dir, symbol, size) if state_dir else (None, None, False)
        )
        stop_price, trailing = _find_stop(list(raw_orders.values()), symbol, size, bot_stop)
        contract_value = specs.get(pos.get("product_id"), (0.0, 0.0))[0]
        # shortcut: linear contracts only (Delta India / USDT-settled); inverse contracts would need 1/price.
        stop_pnl = round((stop_price - entry_price) * size * contract_value, 2) if stop_price and contract_value else None
        opened, at_least = opened_dates.get(pos.get("product_id"), (None, False))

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
                holding_days=(today - date.fromisoformat(opened)).days if opened else None,
                holding_days_at_least=at_least,
                leverage=float(pos.get("leverage", 0) or 0) or None,
                mark_price=round(mark_price, 6) if mark_price else None,
                liquidation_price=round(liq_price, 6) if liq_price else None,
                stop_loss_price=stop_price,
                stop_loss_trailing=trailing,
                stop_loss_pnl=stop_pnl,
                partial_exit_price=partial_price,
                partial_exit_done=partial_done,
            )
        )

    orders = [_to_order(o, *specs.get(o.get("product_id"), (0.0, 0.0))) for o in raw_orders.values()]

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
