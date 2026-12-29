"""Run from backend/: ./venv/bin/python -m unittest test_zerodha_pnl"""
import unittest
from datetime import datetime, timedelta
from unittest.mock import MagicMock, patch

from app.services import zerodha
from app.services.sectors import industry_for, sector_for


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

    def test_sold_holding_is_not_a_short_position(self):
        kite = MagicMock()
        sold = {  # sold 17 PRESTIGE from holdings today: Kite shows qty -17 priced from the sell price
            "exchange": "NSE", "tradingsymbol": "PRESTIGE", "product": "CNC", "quantity": -17,
            "average_price": 1667.10, "sell_price": 1667.10, "last_price": 1628.70, "close_price": 1650.0,
            "realised": 0.0, "unrealised": 652.80, "pnl": 652.80, "m2m": 652.80,
        }
        kite.positions.return_value = {"net": [sold]}
        kite.holdings.return_value = [{"tradingsymbol": "PRESTIGE", "average_price": 1500.0, "quantity": 0}]
        kite.orders.return_value = [{
            "order_id": "1", "status": "COMPLETE", "exchange": "NSE", "tradingsymbol": "PRESTIGE",
            "transaction_type": "SELL", "product": "CNC", "order_type": "MARKET", "quantity": 17,
            "filled_quantity": 17, "average_price": 1667.10,
        }]
        kite.margins.return_value = {}
        kite.order_margins.return_value = []
        kite.get_virtual_contract_note.return_value = [{"charges": {"total": 31.42}}]
        with patch.object(zerodha, "KiteConnect", return_value=kite), \
             patch.object(zerodha, "resolve_zerodha_credentials", return_value=("k", "t")), \
             patch.object(zerodha, "_fetch_quotes", return_value=[]):
            _, pnl, _, positions, _, orders, _ = zerodha._fetch_zerodha_sync()
        self.assertEqual(positions, [])
        self.assertEqual(pnl.unrealized, 0.0)
        self.assertEqual(pnl.realized, round((1667.10 - 1500.0) * 17, 2))
        self.assertEqual(pnl.day, round((1667.10 - 1650.0) * 17, 2))
        self.assertEqual(orders[0].charges, 31.42)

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

    def test_margins_priced_at_entry_and_order_price(self):
        kite = MagicMock()
        kite.order_margins.side_effect = lambda reqs: [{"total": 1000.0 * (i + 1)} for i in range(len(reqs))]
        out = zerodha._order_margins(kite, [
            ("MCX", "A", "BUY", "NRML", 2, 7414.0),
            ("MCX", "B", "SELL", "NRML", 0, 7400.0),  # cancelled / closed: skipped
            ("NFO", "C", "BUY", "NRML", 75, 0.0),     # unknown price: skipped
            ("NFO", "D", "SELL", "NRML", -75, 120.0),
        ])
        self.assertEqual(out, [1000.0, 0.0, 0.0, 2000.0])
        reqs = kite.order_margins.call_args[0][0]
        self.assertEqual([r["order_type"] for r in reqs], ["LIMIT", "LIMIT"])
        self.assertEqual([r["price"] for r in reqs], [7414.0, 120.0])  # fixed price, not live LTP
        self.assertEqual(reqs[1]["quantity"], 75)

    def test_margin_is_kept_until_position_changes(self):
        kite = MagicMock()
        cache: dict = {}
        leg = [("MCX", "A", "BUY", "NRML", 2, 7414.0)]
        kite.order_margins.return_value = [{"total": 45329.75}]
        self.assertEqual(zerodha._cached_margins(kite, cache, [("A", 2)], leg), [45329.75])
        kite.order_margins.return_value = [{"total": 45330.0}]  # Kite's estimate wobbles
        self.assertEqual(zerodha._cached_margins(kite, cache, [("A", 2)], leg), [45329.75])
        self.assertEqual(kite.order_margins.call_count, 1)
        self.assertEqual(zerodha._cached_margins(kite, cache, [("A", 4)], leg), [45330.0])  # qty changed
        self.assertEqual(list(cache), [("A", 4)])  # stale key dropped


class EntryDate(unittest.TestCase):
    def test_only_a_position_opened_this_session_gets_a_date(self):
        friday = datetime.now(zerodha.IST) - timedelta(days=2)  # Kite still shows it on Sunday
        orders = [{"tradingsymbol": "GOLD", "filled_quantity": 1, "order_timestamp": friday}]
        days = lambda qty, overnight: zerodha._days_since_entry_today(
            {"tradingsymbol": "GOLD", "quantity": qty, "overnight_quantity": overnight}, orders)
        self.assertEqual(days(1, 0), 2)
        self.assertEqual(days(-1, 1), 2)  # reversed today
        self.assertIsNone(days(1, 1))  # carried


class Holdings(unittest.TestCase):
    def test_unsettled_shares_count_in_quantity(self):
        kite = MagicMock()
        kite.positions.return_value = {"net": []}
        kite.holdings.return_value = [{"tradingsymbol": "TCS", "exchange": "NSE", "quantity": 3, "t1_quantity": 2,
                                       "average_price": 100.0, "last_price": 110.0, "pnl": 50.0, "day_change": 1.0}]
        kite.orders.return_value = []
        kite.margins.return_value = {}
        with patch.object(zerodha, "KiteConnect", return_value=kite), \
             patch.object(zerodha, "resolve_zerodha_credentials", return_value=("k", "t")), \
             patch.object(zerodha, "_fetch_quotes", return_value=[]):
            result = zerodha._fetch_zerodha_sync()
        [holding] = next(r for r in result if isinstance(r, list) and r)
        self.assertEqual((holding.quantity, holding.t1_quantity, holding.invested_value), (5, 2, 500))
        self.assertEqual(holding.sector, "Information Technology")
        self.assertEqual(holding.industry, "Information Technology Services")


class Sector(unittest.TestCase):
    def test_isin_then_symbol_then_other(self):
        self.assertEqual(sector_for("RENAMED", "INE466L01038"), "Financial Services")
        self.assertEqual(sector_for("TCS", "INE000000000"), "Information Technology")  # ISIN changed by a split
        self.assertEqual(sector_for("RELIANCE"), "Oil, Gas & Consumable Fuels")
        self.assertEqual(sector_for("GOLDBEES"), "Other")
        self.assertEqual(industry_for("RENAMED", "INE758T01015"), "Air Freight/Couriers")
        self.assertEqual(industry_for("ETERNAL", "INE000000000"), "Air Freight/Couriers")
        self.assertEqual(industry_for("GOLDBEES"), "")


if __name__ == "__main__":
    unittest.main()
