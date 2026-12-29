from __future__ import annotations

import asyncio
import logging
import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from kiteconnect import KiteConnect
from kiteconnect.exceptions import KiteException, TokenException

from app.config import resolve_zerodha_credentials
from app.models import (
    ExchangeAuthStatus,
    ExchangePnlSummary,
    HoldingItem,
    IndexQuote,
    MarginSummary,
    OrderItem,
    PositionItem,
)
from app.services.sectors import industry_for, sector_for

_OPT_REGEX = re.compile(r"(\d+(?:\.\d+)?)(CE|PE)$")
logger = logging.getLogger("dashboard.zerodha")

IST = timezone(timedelta(hours=5, minutes=30))
# Kite's margin estimate wobbles every tick even at a fixed price, so the first answer for a
# position / order is kept until its qty or price changes (the key), or it disappears.
_position_margin_cache: dict[tuple, float] = {}
_order_margin_cache: dict[tuple, float] = {}
_charges_cache: dict[str, float] = {}  # order_id -> charges; a filled order's charges never change
MCX_COMMODITIES = ("CRUDEOILM", "GOLDPETAL")
_mcx_cache: tuple[Optional[date], list[dict]] = (None, [])


def _classify_zerodha_segment(exchange: str, tradingsymbol: str) -> tuple[str, str]:
    ex = (exchange or "").upper()
    sym = (tradingsymbol or "").upper()
    if ex == "MCX":
        return "MCX", "Zerodha-MCX"
    if ex in ("NFO", "BFO"):
        return "OPTIONS", "Zerodha-Options"
    return "STOCKS", "Zerodha-Stocks"


def _parse_option_meta(tradingsymbol: str) -> tuple[Optional[float], Optional[str]]:
    match = _OPT_REGEX.search((tradingsymbol or "").upper())
    if not match:
        return None, None
    return float(match.group(1)), match.group(2)  # type: ignore[return-value]


def _pick_mcx_contract(instruments: list[dict], name: str, today: date, held: set[str]) -> Optional[str]:
    """Contract of an open position if any, else the nearest unexpired future."""
    # shortcut: with no open position, shows the expiring month during roll week; switch by volume/OI if that misleads
    futures = sorted(
        (i for i in instruments if i["name"] == name and i["instrument_type"] == "FUT" and i["expiry"] >= today),
        key=lambda i: (i["tradingsymbol"] not in held, i["expiry"]),
    )
    return futures[0]["tradingsymbol"] if futures else None


def _mcx_instruments(kite: KiteConnect, today: date) -> list[dict]:
    """The MCX instrument dump is large, so keep it for the IST day (failures are not cached)."""
    global _mcx_cache
    if _mcx_cache[0] != today:
        rows = [i for i in kite.instruments("MCX") if i["name"] in MCX_COMMODITIES]
        _mcx_cache = (today, rows)
    return _mcx_cache[1]


def _to_quote(symbol: str, raw: dict) -> IndexQuote:
    ltp = float(raw.get("last_price", 0) or 0)
    ohlc = raw.get("ohlc", {}) or {}
    prev_close = float(ohlc.get("close", 0) or 0)
    net_change = float(raw.get("net_change", 0) or 0)
    change = (ltp - prev_close) if prev_close > 0 else net_change
    change_pct = (change / prev_close * 100.0) if prev_close > 0 else 0.0
    return IndexQuote(
        symbol=symbol,
        ltp=round(ltp, 2),
        change=round(change, 2),
        change_pct=round(change_pct, 2),
        open=round(float(ohlc.get("open", 0) or 0), 2),
        high=round(float(ohlc.get("high", 0) or 0), 2),
        low=round(float(ohlc.get("low", 0) or 0), 2),
        prev_close=round(prev_close, 2),
    )


def _fetch_quotes(kite: KiteConnect, raw_positions: dict) -> list[IndexQuote]:
    keys = {"NSE:NIFTY 50": "NIFTY 50"}
    try:
        today = datetime.now(IST).date()
        held = {
            str(p.get("tradingsymbol", ""))
            for p in raw_positions.get("net", [])
            if p.get("exchange") == "MCX" and float(p.get("quantity", 0) or 0) != 0
        }
        instruments = _mcx_instruments(kite, today)
        for name in MCX_COMMODITIES:
            symbol = _pick_mcx_contract(instruments, name, today, held)
            if symbol:
                keys[f"MCX:{symbol}"] = symbol
            else:
                logger.warning("No MCX future found for %s", name)
    except Exception as exc:
        logger.warning("Could not resolve MCX contracts: %s", exc)

    try:
        raw = kite.quote(list(keys))
        return [_to_quote(label, raw[key]) for key, label in keys.items() if raw.get(key)]
    except Exception as exc:
        logger.debug("Could not fetch market quotes: %s", exc)
        return []


def _order_price(order: dict) -> float:
    return float(order.get("average_price") or order.get("price") or order.get("trigger_price") or 0)


def _order_margins(kite: KiteConnect, legs: list[tuple]) -> list[float]:
    """Margin Kite blocks for each (exchange, symbol, side, product, qty, price) leg, in input order; 0 if unknown.

    Priced as a LIMIT at the given price (entry / fill price), not MARKET, so the figure stays
    fixed instead of following the live price on every poll.
    """
    reqs = [
        {"exchange": ex, "tradingsymbol": sym, "transaction_type": str(side).upper(), "variety": "regular",
         "product": product, "order_type": "LIMIT", "quantity": abs(int(qty)), "price": price}
        for ex, sym, side, product, qty, price in legs
    ]
    valid = [i for i, r in enumerate(reqs) if r["quantity"] > 0 and r["price"] > 0]
    out = [0.0] * len(reqs)
    if not valid:
        return out
    try:
        results = kite.order_margins([reqs[i] for i in valid]) or []
    except Exception as exc:
        logger.debug("Could not fetch order_margins: %s", exc)
        return out
    for i, item in zip(valid, results):  # Kite answers in request order
        out[i] = float(item.get("total", 0) or 0)
    return out


def _cached_margins(kite: KiteConnect, cache: dict[tuple, float], keys: list[tuple], legs: list[tuple]) -> list[float]:
    """_order_margins, but each key's first non-zero answer is reused; keys no longer present are dropped."""
    missing = [i for i, k in enumerate(keys) if k not in cache]
    for i, m in zip(missing, _order_margins(kite, [legs[i] for i in missing])):
        if m > 0:
            cache[keys[i]] = m
    for k in set(cache) - set(keys):
        del cache[k]
    return [cache.get(k, 0.0) for k in keys]


def _is_sold_holding(pos: dict) -> bool:
    """CNC can't go short, so a negative CNC quantity is a sale from holdings, not an open position."""
    return str(pos.get("product", "")).upper() == "CNC" and float(pos.get("quantity", 0) or 0) < 0


def _days_since_entry_today(pos: dict, orders: list[dict]) -> Optional[int]:
    """Days since entry for a position opened in the session Kite is showing; None if it was carried in.

    The date comes from the order, not the clock: after midnight and on weekends Kite still shows the last session.
    """
    if float(pos.get("overnight_quantity", 0) or 0) * float(pos.get("quantity", 0) or 0) > 0:
        # shortcut: a carried position closed and re-entered on the same side the same day keeps its old date.
        return None
    dates = [
        str(o.get("order_timestamp"))[:10] for o in orders
        if o.get("tradingsymbol") == pos.get("tradingsymbol")
        and float(o.get("filled_quantity", 0) or 0) > 0 and o.get("order_timestamp")
    ]
    return (datetime.now(IST).date() - date.fromisoformat(min(dates))).days if dates else None


def _order_charges(kite: KiteConnect, orders: list[dict]) -> dict[str, float]:
    """Brokerage + taxes Kite's contract note would show for each filled order, by order_id."""
    todo = [
        o for o in orders
        if str(o.get("status", "")).upper() == "COMPLETE" and float(o.get("filled_quantity", 0) or 0) > 0
        and str(o.get("order_id", "")) not in _charges_cache
    ]
    if todo:
        params = [
            {"order_id": str(o.get("order_id", "")), "exchange": o.get("exchange"), "tradingsymbol": o.get("tradingsymbol"),
             "transaction_type": o.get("transaction_type"), "variety": o.get("variety", "regular"),
             "product": o.get("product"), "order_type": o.get("order_type"),
             "quantity": int(float(o.get("filled_quantity", 0) or 0)), "average_price": _order_price(o)}
            for o in todo
        ]
        try:
            results = kite.get_virtual_contract_note(params) or []  # read-only charges calculator
            for o, item in zip(todo, results):  # Kite answers in request order
                _charges_cache[str(o.get("order_id", ""))] = float((item.get("charges") or {}).get("total", 0) or 0)
        except Exception as exc:
            logger.debug("Could not fetch order charges: %s", exc)
    for k in set(_charges_cache) - {str(o.get("order_id", "")) for o in orders}:
        del _charges_cache[k]
    return _charges_cache


def _fetch_zerodha_sync() -> tuple[
    ExchangeAuthStatus,
    ExchangePnlSummary,
    Optional[MarginSummary],
    list[PositionItem],
    list[HoldingItem],
    list[OrderItem],
    list[IndexQuote],
]:
    api_key, access_token = resolve_zerodha_credentials()
    if not api_key or not access_token:
        logger.warning("Zerodha credentials missing (api_key=%s, access_token=%s)", bool(api_key), bool(access_token))
        return (
            ExchangeAuthStatus(
                exchange="Zerodha",
                status="Missing Token",
                detail="api_key or access_token not found in configured path",
            ),
            ExchangePnlSummary(realized=0.0, unrealized=0.0, total=0.0, currency="INR"),
            None,
            [],
            [],
            [],
            [],
        )

    kite = KiteConnect(api_key=api_key, timeout=8)
    kite.set_access_token(access_token)

    try:
        raw_positions = kite.positions()
        raw_holdings = kite.holdings()
        raw_orders = kite.orders()
        raw_margins = kite.margins()
    except TokenException as exc:
        logger.warning("Zerodha token expired/invalid: %s", exc)
        return (
            ExchangeAuthStatus(
                exchange="Zerodha",
                status="Token Expired",
                detail=str(exc),
            ),
            ExchangePnlSummary(realized=0.0, unrealized=0.0, total=0.0, currency="INR"),
            None,
            [],
            [],
            [],
            [],
        )
    except KiteException as exc:
        logger.error("Zerodha KiteException: %s", exc)
        return (
            ExchangeAuthStatus(
                exchange="Zerodha",
                status="Auth Error",
                detail=str(exc),
            ),
            ExchangePnlSummary(realized=0.0, unrealized=0.0, total=0.0, currency="INR"),
            None,
            [],
            [],
            [],
            [],
        )
    except Exception as exc:
        logger.exception("Zerodha fetch failed unexpectedly: %s", exc)
        return (
            ExchangeAuthStatus(
                exchange="Zerodha",
                status="Unreachable",
                detail=str(exc),
            ),
            ExchangePnlSummary(realized=0.0, unrealized=0.0, total=0.0, currency="INR"),
            None,
            [],
            [],
            [],
            [],
        )

    quotes = _fetch_quotes(kite, raw_positions if isinstance(raw_positions, dict) else {})

    net_positions = raw_positions.get("net", []) if isinstance(raw_positions, dict) else []

    open_for_margin = [p for p in net_positions if float(p.get("quantity", 0) or 0) != 0 and not _is_sold_holding(p)]
    position_margins = _cached_margins(kite, _position_margin_cache, [
        (p.get("exchange"), p.get("tradingsymbol"), p.get("product"), p.get("quantity"), p.get("average_price"))
        for p in open_for_margin
    ], [
        (p.get("exchange", "NSE"), p.get("tradingsymbol", ""),
         "SELL" if float(p.get("quantity", 0) or 0) < 0 else "BUY",
         p.get("product", "NRML"), float(p.get("quantity", 0) or 0), float(p.get("average_price", 0) or 0))
        for p in open_for_margin
    ])
    margin_by_key = {
        (str(p.get("exchange", "")), str(p.get("tradingsymbol", ""))): m
        for p, m in zip(open_for_margin, position_margins)
    }

    positions: list[PositionItem] = []
    total_realized = 0.0
    total_unrealized = 0.0
    total_day = 0.0

    holding_cost = {str(h.get("tradingsymbol", "")): float(h.get("average_price", 0) or 0) for h in raw_holdings or []}

    for idx, pos in enumerate(net_positions):
        qty = float(pos.get("quantity", 0) or 0)
        if _is_sold_holding(pos):
            # Kite prices it as a short from the sell price; the real PnL is against the holding's cost.
            sell = float(pos.get("sell_price") or pos.get("average_price") or 0)
            cost = holding_cost.get(str(pos.get("tradingsymbol", "")), 0.0)
            prev_close = float(pos.get("close_price", 0) or 0)
            total_realized += (sell - cost) * abs(qty) if cost > 0 else 0.0
            total_day += (sell - prev_close) * abs(qty) if prev_close > 0 else 0.0
            continue
        # m2m is measured from the previous close, so a carried position counts only today's move.
        total_day += float(pos.get("m2m", 0) or 0)
        realized = float(pos.get("realised", 0) or 0)
        unrealized = float(pos.get("unrealised", 0) or 0)
        pnl = float(pos.get("pnl", realized + unrealized) or 0)

        # Kite keeps a closed position's PnL in "unrealised"; it is booked, so count it as realized.
        if qty == 0:
            total_realized += pnl
            continue

        total_realized += realized
        total_unrealized += unrealized

        exchange_name = str(pos.get("exchange", "NSE"))
        symbol = str(pos.get("tradingsymbol", ""))
        segment, bot_name = _classify_zerodha_segment(exchange_name, symbol)
        strike, opt_type = _parse_option_meta(symbol) if segment == "OPTIONS" else (None, None)

        entry_price = float(pos.get("average_price", 0) or 0)
        ltp = float(pos.get("last_price", 0) or 0)
        side = "SHORT" if qty < 0 else "LONG"
        abs_qty = abs(qty)
        margin_key = (exchange_name, symbol)
        invested = margin_by_key.get(margin_key, 0.0)
        if invested <= 0:
            invested = entry_price * abs_qty
        pnl_pct = (pnl / invested * 100.0) if invested > 0 else 0.0

        positions.append(
            PositionItem(
                id=f"zerodha-{idx}-{symbol}",
                exchange="Zerodha",
                segment=segment,  # type: ignore[arg-type]
                bot_name=bot_name,
                symbol=symbol,
                side=side,  # type: ignore[arg-type]
                quantity=qty,
                entry_price=round(entry_price, 2),
                ltp=round(ltp, 2),
                notional_value=round(invested, 2),
                realized_pnl=round(realized, 2),
                unrealized_pnl=round(unrealized, 2),
                total_pnl=round(pnl, 2),
                pnl_pct=round(pnl_pct, 2),
                currency="INR",
                product=str(pos.get("product", "")),
                holding_days=_days_since_entry_today(pos, raw_orders or []),
                strike=strike,
                option_type=opt_type,  # type: ignore[arg-type]
            )
        )

    raw_orders = list(reversed(raw_orders or []))
    order_margins = _cached_margins(kite, _order_margin_cache, [
        (o.get("order_id"), o.get("status"), o.get("quantity"), _order_price(o)) for o in raw_orders
    ], [
        (o.get("exchange", "NSE"), o.get("tradingsymbol", ""), o.get("transaction_type", "BUY"),
         o.get("product", "NRML"),
         # Cancelled orders and pending stop-losses (exits) block no margin of their own.
         0 if str(o.get("status", "")).upper() in ("CANCELLED", "TRIGGER PENDING") else float(o.get("quantity", 0) or 0),
         _order_price(o))
        for o in raw_orders
    ])
    charges = _order_charges(kite, raw_orders)
    orders: list[OrderItem] = []
    for ord_raw, ord_margin in zip(raw_orders, order_margins):
        status_str = str(ord_raw.get("status", "")).upper()
        ex_name = str(ord_raw.get("exchange", "NSE"))
        sym = str(ord_raw.get("tradingsymbol", ""))
        seg, _ = _classify_zerodha_segment(ex_name, sym)
        orders.append(
            OrderItem(
                id=str(ord_raw.get("order_id", "")),
                exchange="Zerodha",
                segment=seg,  # type: ignore[arg-type]
                symbol=sym,
                side=str(ord_raw.get("transaction_type", "BUY")).upper(),  # type: ignore[arg-type]
                order_type=str(ord_raw.get("order_type", "MARKET")),
                quantity=float(ord_raw.get("quantity", 0) or 0),
                filled_quantity=float(ord_raw.get("filled_quantity", 0) or 0),
                price=float(ord_raw.get("average_price") or ord_raw.get("price") or 0),
                margin=round(ord_margin, 2) if ord_margin > 0 else None,
                charges=round(charges[oid], 2) if (oid := str(ord_raw.get("order_id", ""))) in charges else None,
                status=status_str,
                is_rejected=status_str == "REJECTED",
                status_message=str(ord_raw.get("status_message") or ""),
                timestamp=str(ord_raw.get("order_timestamp") or ""),
                tag=str(ord_raw.get("tag") or ""),
            )
        )

    eq_margin = raw_margins.get("equity", {}) if isinstance(raw_margins, dict) else {}
    comm_margin = raw_margins.get("commodity", {}) if isinstance(raw_margins, dict) else {}
    used = float(eq_margin.get("utilised", {}).get("debits", 0) or 0) + float(
        comm_margin.get("utilised", {}).get("debits", 0) or 0
    )
    available = float(eq_margin.get("available", {}).get("live_balance", 0) or 0) + float(
        comm_margin.get("available", {}).get("live_balance", 0) or 0
    )
    total_margin = used + available
    util_pct = (used / total_margin * 100.0) if total_margin > 0 else 0.0

    margin_summary = MarginSummary(
        exchange="Zerodha",
        currency="INR",
        used=round(used, 2),
        available=round(available, 2),
        total=round(total_margin, 2),
        utilization_pct=round(util_pct, 1),
    )

    pnl_summary = ExchangePnlSummary(
        realized=round(total_realized, 2),
        unrealized=round(total_unrealized, 2),
        total=round(total_realized + total_unrealized, 2),
        currency="INR",
        day=round(total_day, 2),
    )

    holdings: list[HoldingItem] = []
    for h in raw_holdings or []:
        t1_qty = float(h.get("t1_quantity", 0) or 0)
        qty = float(h.get("quantity", 0) or 0) + t1_qty
        if qty <= 0:
            continue
        avg_price = float(h.get("average_price", 0) or 0)
        ltp = float(h.get("last_price", 0) or 0)
        invested = avg_price * qty
        current = ltp * qty
        overall_pnl = float(h.get("pnl", current - invested) or 0)
        day_change = float(h.get("day_change", 0) or 0)
        day_pnl = day_change * qty
        pnl_pct = (overall_pnl / invested * 100.0) if invested > 0 else 0.0
        holdings.append(
            HoldingItem(
                symbol=str(h.get("tradingsymbol", "")),
                exchange=str(h.get("exchange", "NSE")),
                quantity=qty,
                average_price=round(avg_price, 2),
                ltp=round(ltp, 2),
                invested_value=round(invested, 2),
                current_value=round(current, 2),
                day_pnl=round(day_pnl, 2),
                overall_pnl=round(overall_pnl, 2),
                pnl_pct=round(pnl_pct, 2),
                t1_quantity=t1_qty,
                sector=sector_for(str(h.get("tradingsymbol", "")), str(h.get("isin", ""))),
                industry=industry_for(str(h.get("tradingsymbol", "")), str(h.get("isin", ""))),
            )
        )

    logger.debug(
        "Zerodha fetched: positions=%d holdings=%d orders=%d net_pnl=%.2f",
        len(positions),
        len(holdings),
        len(orders),
        pnl_summary.total,
    )
    return (
        ExchangeAuthStatus(exchange="Zerodha", status="Authenticated", detail="Connected"),
        pnl_summary,
        margin_summary,
        positions,
        holdings,
        orders[:50],
        quotes,
    )


async def fetch_zerodha_data():
    return await asyncio.to_thread(_fetch_zerodha_sync)
