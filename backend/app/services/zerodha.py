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

_OPT_REGEX = re.compile(r"(\d+(?:\.\d+)?)(CE|PE)$")
logger = logging.getLogger("dashboard.zerodha")

IST = timezone(timedelta(hours=5, minutes=30))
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

    # Fetch exact margin/capital blocked per open position via Kite order_margins
    open_for_margin = [p for p in net_positions if float(p.get("quantity", 0) or 0) != 0]
    margin_by_key: dict[tuple[str, str], float] = {}
    if open_for_margin:
        try:
            margin_reqs = [
                {
                    "exchange": p.get("exchange", "NSE"),
                    "tradingsymbol": p.get("tradingsymbol", ""),
                    "transaction_type": "SELL" if float(p.get("quantity", 0) or 0) < 0 else "BUY",
                    "variety": "regular",
                    "product": p.get("product", "NRML"),
                    "order_type": "MARKET",
                    "quantity": abs(int(float(p.get("quantity", 0) or 0))),
                }
                for p in open_for_margin
            ]
            for m_item in kite.order_margins(margin_reqs) or []:
                m_key = (
                    str(m_item.get("exchange", "")),
                    str(m_item.get("tradingsymbol", "")),
                )
                margin_by_key[m_key] = float(m_item.get("total", 0) or 0)
        except Exception as exc:
            logger.debug("Could not fetch order_margins: %s", exc)

    positions: list[PositionItem] = []
    total_realized = 0.0
    total_unrealized = 0.0
    total_day = 0.0

    for idx, pos in enumerate(net_positions):
        qty = float(pos.get("quantity", 0) or 0)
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
                strike=strike,
                option_type=opt_type,  # type: ignore[arg-type]
            )
        )

    orders: list[OrderItem] = []
    for ord_raw in reversed(raw_orders or []):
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
        qty = float(h.get("quantity", 0) or 0) + float(h.get("t1_quantity", 0) or 0)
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
