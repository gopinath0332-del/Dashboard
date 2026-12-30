"""Paper trades of the mcx-comm bot (Crude Oil Mini ORB), read from its data/crude_orb files. Never writes there."""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.config import settings
from app.models import PaperEvening, PaperTradeItem, PaperTrading

logger = logging.getLogger("dashboard.paper")
IST = timezone(timedelta(hours=5, minutes=30))
BARRELS_PER_LOT = 10


def _option_charges(buy: float, sell: float, units: int) -> float:
    """Same formula as option_charges in mcx-comm/src/charges.py; the bot does not store an option's result."""
    b, s = buy * units, sell * units
    fees = 40 + 0.0005 * (b + s) + 0.000001 * (b + s)
    return fees * 1.18 + 0.0005 * s + 0.00003 * b


def _evening(day: str, record: dict, today: str) -> PaperEvening:
    status = str(record["status"])
    if status == "running" and day != today:
        status = "interrupted"
    return PaperEvening(
        date=day,
        status=status,
        contract=record.get("contract", ""),
        range_high=record.get("high"),
        range_low=record.get("low"),
        lots=record.get("lots"),
    )


def _futures(day: str, entries: list[dict]) -> list[PaperTradeItem]:
    return [
        PaperTradeItem(
            id=f"FUTURE-{day}-{n}",
            date=day,
            kind="FUTURE",
            contract=e["contract"],
            side=e["type"],
            lots=e["lots"],
            entry_price=e["entryPrice"],
            exit_price=e["exitPrice"],
            charges=e["tradingCharge"],
            net_pnl=e["pnlAmount"],
            status="CLOSED",
            note=e["notes"],
        )
        for n, e in enumerate(entries, 1)
        # Evenings with real orders are saved in the same folder, with estimated prices.
        if not e["notes"].startswith("Live mode")
    ]


def _options(day: str, rows: dict[str, dict], running: bool) -> list[PaperTradeItem]:
    out = []
    for n, r in rows.items():
        item = PaperTradeItem(id=f"OPTION-{day}-{n}", date=day, kind="OPTION", status="MISSED", note=r.get("missed", ""))
        if "buy" in r:
            item.contract, item.side, item.lots, item.entry_price = r["contract"], "BUY", r["lots"], r["buy"]
            item.note = f"Entry {r['bought'][11:19]}"
            if "sell" in r:
                units = r["lots"] * BARRELS_PER_LOT
                charges = _option_charges(r["buy"], r["sell"], units)
                item.status, item.exit_price = "CLOSED", r["sell"]
                item.charges = round(charges, 2)
                item.net_pnl = round((r["sell"] - r["buy"]) * units - charges, 2)
                item.note += f", exit {r['sold'][11:19]} by {r['reason'].replace('_', ' ').lower()}"
            elif running:
                item.status = "OPEN"
            else:
                item.note += ", no exit price recorded"
        out.append(item)
    return out


def read_paper_trading(folder: Path) -> PaperTrading:
    # shortcut: reads every evening's files on each refresh; cache finished evenings once there are several hundred.
    if not folder.is_dir():
        return PaperTrading(error=f"Paper trade folder not found: {folder}. Set MCX_APP_PATH in backend/.env.")
    today = datetime.now(IST).strftime("%Y-%m-%d")
    evenings: dict[str, PaperEvening] = {}
    trades: list[PaperTradeItem] = []
    failed: list[str] = []
    for kind in ("days", "journal", "options"):  # days first: options need the evening's status
        for path in sorted((folder / kind).glob("*.json")):
            day = path.stem
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                if kind == "days":
                    evenings[day] = _evening(day, data, today)
                elif kind == "journal":
                    trades += _futures(day, data)
                else:
                    trades += _options(day, data, day in evenings and evenings[day].status == "running")
            except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
                logger.warning("Could not read paper record %s/%s: %s: %s", kind, path.name, type(exc).__name__, exc)
                failed.append(f"{kind}/{path.name}")
    trades.sort(key=lambda t: (t.date, t.id), reverse=True)
    return PaperTrading(
        error=f"Not counted, unreadable: {', '.join(failed)}" if failed else "",
        evening=evenings[max(evenings)] if evenings else None,
        trades=trades,
    )


async def fetch_paper_trading() -> PaperTrading:
    try:
        return await asyncio.to_thread(read_paper_trading, Path(settings.mcx_app_path) / "data" / "crude_orb")
    except Exception as exc:  # e.g. no permission: paper data must never break the live page
        logger.warning("Paper trades not available: %s", exc)
        return PaperTrading(error="Paper trades could not be read; see the dashboard log.")
