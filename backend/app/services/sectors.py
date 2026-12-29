"""Stock -> sector from NSE's official Nifty 1000 list, and industry from TradingView (Kite reports neither)."""
import csv
from pathlib import Path

_DATA = Path(__file__).parent.parent / "data"


def _load(filename: str) -> dict[str, str]:
    """Both files name their label column "Industry"; NSE's holds the broad sector."""
    labels: dict[str, str] = {}
    with (_DATA / filename).open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            labels[row["ISIN Code"]] = labels[row["Symbol"]] = row["Industry"]
    return labels


# shortcut: dated snapshots, replace both CSVs (niftyindices.com, TradingView screener) when holdings show up under "Other"
_SECTORS = _load("ind_nifty1000_list_2026-12-24.csv")
_INDUSTRIES = _load("tradingview_industry_2026-12-29.csv")


def sector_for(symbol: str, isin: str = "") -> str:
    """ISIN first (same on NSE and BSE), then symbol, as a split changes the ISIN."""
    return _SECTORS.get(isin) or _SECTORS.get(symbol) or "Other"


def industry_for(symbol: str, isin: str = "") -> str:
    """Same lookup as `sector_for`; empty when unknown."""
    return _INDUSTRIES.get(isin) or _INDUSTRIES.get(symbol) or ""
