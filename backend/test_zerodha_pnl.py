"""Run from backend/: ./venv/bin/python -m unittest test_zerodha_pnl"""
import unittest
from unittest.mock import MagicMock, patch

from app.services import zerodha


def position(symbol: str, qty: int, realised: float, unrealised: float) -> dict:
    return {
        "exchange": "MCX", "tradingsymbol": symbol, "quantity": qty, "average_price": 100.0,
        "last_price": 90.0, "realised": realised, "unrealised": unrealised, "pnl": realised + unrealised,
    }


class ZerodhaPnl(unittest.TestCase):
    def test_closed_position_is_not_unrealized(self):
        kite = MagicMock()
        kite.positions.return_value = {"net": [
            position("OPEN", -2, 0.0, 13380.0),
            position("CLOSED", 0, 0.0, 2733.25),  # Kite reports a closed position's PnL as unrealised
        ]}
        kite.holdings.return_value = []
        kite.orders.return_value = []
        kite.margins.return_value = {}
        kite.order_margins.return_value = []
        with patch.object(zerodha, "KiteConnect", return_value=kite), \
             patch.object(zerodha, "resolve_zerodha_credentials", return_value=("k", "t")), \
             patch.object(zerodha, "_fetch_quotes", return_value=[]):
            _, pnl, _, positions, *_ = zerodha._fetch_zerodha_sync()
        self.assertEqual(pnl.unrealized, 13380.0)
        self.assertEqual(pnl.realized, 2733.25)
        self.assertEqual(pnl.total, 16113.25)
        self.assertEqual([p.symbol for p in positions], ["OPEN"])

    def test_day_pnl_is_m2m_not_pnl_since_entry(self):
        kite = MagicMock()
        carried = position("CARRIED", -2, 0.0, 13380.0)  # opened days ago: pnl is since entry
        carried["m2m"] = 1200.0  # only today's move from the previous close
        closed = position("CLOSED", 0, 0.0, 2733.25)
        closed["m2m"] = -300.0
        kite.positions.return_value = {"net": [carried, closed]}
        kite.holdings.return_value = []
        kite.orders.return_value = []
        kite.margins.return_value = {}
        kite.order_margins.return_value = []
        with patch.object(zerodha, "KiteConnect", return_value=kite), \
             patch.object(zerodha, "resolve_zerodha_credentials", return_value=("k", "t")), \
             patch.object(zerodha, "_fetch_quotes", return_value=[]):
            _, pnl, *_ = zerodha._fetch_zerodha_sync()
        self.assertEqual(pnl.day, 900.0)
        self.assertEqual(pnl.total, 16113.25)  # positions view still shows PnL since entry


if __name__ == "__main__":
    unittest.main()
