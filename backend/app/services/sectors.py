"""Stock -> sector, from NSE's official Nifty 1000 list (Kite does not report sectors)."""
import csv
from pathlib import Path

# shortcut: a dated snapshot, replace the CSV (niftyindices.com) when holdings start showing up under "Other"
_CSV = Path(__file__).parent.parent / "data" / "ind_nifty1000_list_2026-12-24.csv"

_SECTORS: dict[str, str] = {}
with _CSV.open(encoding="utf-8-sig", newline="") as f:
    for row in csv.DictReader(f):
        _SECTORS[row["ISIN Code"]] = _SECTORS[row["Symbol"]] = row["Industry"]


def sector_for(symbol: str, isin: str = "") -> str:
    """ISIN first (same on NSE and BSE), then symbol, as a split changes the ISIN."""
    return _SECTORS.get(isin) or _SECTORS.get(symbol) or "Other"
