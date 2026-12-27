"""Run from backend/: ./venv/bin/python -m unittest test_delta_orders"""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from app.config import resolve_delta_state_dir, settings
from app.services.delta import _bot_levels, _find_stop, _opened_on, _to_order


class ToOrder(unittest.TestCase):
    def test_untriggered_stop(self):
        o = _to_order({"state": "pending", "size": 10, "unfilled_size": 10, "stop_price": "0.17",
                       "created_at": "2026-12-14T07:00:29.439410Z"})
        self.assertEqual((o.status, o.filled_quantity, o.price), ("TRIGGER PENDING", 0, 0.17))
        self.assertEqual(o.timestamp, "2026-12-14 12:30:29")

    def test_filled(self):
        o = _to_order({"state": "closed", "size": 10, "unfilled_size": 0, "limit_price": "2",
                       "average_fill_price": "1.9", "updated_at": "1725865012000000"})
        self.assertEqual((o.status, o.filled_quantity, o.price), ("COMPLETE", 10, 1.9))
        self.assertEqual(o.timestamp, "2024-09-09 12:26:52")

    def test_cancelled_is_not_rejected(self):
        self.assertFalse(_to_order({"state": "cancelled"}).is_rejected)

    def test_margin_is_notional_over_leverage(self):
        raw = {"state": "closed", "size": 3024, "unfilled_size": 0, "average_fill_price": "0.04"}
        self.assertEqual(_to_order(raw, contract_value=1, leverage=10).margin, 12.1)
        self.assertIsNone(_to_order(raw).margin)  # leverage unknown
        self.assertIsNone(_to_order({**raw, "reduce_only": True}, 1, 10).margin)  # stop-loss / exit


class FindStop(unittest.TestCase):
    def test_picks_first_waiting_stop_loss(self):
        sl = {"product_symbol": "WLDUSD", "state": "pending", "stop_order_type": "stop_loss_order",
              "side": "sell", "stop_price": "0.19", "trail_amount": None}
        orders = [
            sl,
            {**sl, "stop_price": "0.2", "trail_amount": "0.01"},
            {**sl, "stop_price": "0.22", "stop_order_type": "take_profit_order"},
            {**sl, "stop_price": "0.22", "state": "cancelled"},
            {**sl, "stop_price": "0.22", "product_symbol": "HUSD"},
            {**sl, "stop_price": "0.23", "side": "buy"},
        ]
        self.assertEqual(_find_stop(orders, "WLDUSD", 10), (0.2, True))
        self.assertEqual(_find_stop(orders, "WLDUSD", -10), (0.23, False))  # short exits with a buy
        self.assertEqual(_find_stop(orders, "ZECUSD", 10), (None, False))

    def test_bot_stop_competes_with_exchange_stop(self):
        sl = {"product_symbol": "WLDUSD", "state": "pending", "stop_order_type": "stop_loss_order",
              "side": "sell", "stop_price": "0.1946"}
        self.assertEqual(_find_stop([sl], "WLDUSD", 10, 0.21), (0.21, True))
        self.assertEqual(_find_stop([sl], "WLDUSD", 10, 0.19), (0.1946, False))  # Delta's fires first
        self.assertEqual(_find_stop([{**sl, "side": "buy"}], "WLDUSD", -10, 0.18), (0.18, True))

    def test_reads_bot_state_file(self):
        none = (None, None, False)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "WLDUSD_donchian_channel_state.json"
            state = {"current_position": 1, "trailing_stop_level": 0.21, "tp_level": 0.3, "partial_exit_done": False}
            path.write_text(json.dumps(state))
            self.assertEqual(_bot_levels(Path(tmp), "WLDUSD", 10), (0.21, 0.3, False))
            self.assertEqual(_bot_levels(Path(tmp), "WLDUSD", -10), none)  # state is for the other side
            self.assertEqual(_bot_levels(Path(tmp), "HUSD", 10), none)
            path.write_text(json.dumps({**state, "partial_exit_done": True}))
            self.assertEqual(_bot_levels(Path(tmp), "WLDUSD", 10), (0.21, None, True))
            path.write_text(json.dumps({"current_position": 1, "trailing_stop_level": 0.21}))
            self.assertEqual(_bot_levels(Path(tmp), "WLDUSD", 10), (0.21, None, False))  # no partial exit
            os.utime(path, (0, 0))
            self.assertEqual(_bot_levels(Path(tmp), "WLDUSD", 10), none)  # bot stopped updating
            path.write_text('{"current_pos')  # caught mid-write
            self.assertEqual(_bot_levels(Path(tmp), "WLDUSD", 10), none)


class StateDir(unittest.TestCase):
    def test_found_from_bot_folder_or_its_config_folder(self):
        self.addCleanup(resolve_delta_state_dir.cache_clear)
        with tempfile.TemporaryDirectory() as tmp:
            bot = Path(tmp) / "delta-exchange-alog"
            state = bot / "data" / "state"
            state.mkdir(parents=True)
            (bot / "config").mkdir()
            for app_path, expected in [(bot / "config", state), (bot, state), (Path(tmp) / "x" / "y", None), ("", None)]:
                resolve_delta_state_dir.cache_clear()
                with mock.patch.object(settings, "delta_app_path", str(app_path)):
                    self.assertEqual(resolve_delta_state_dir(), expected)


class OpenedOn(unittest.TestCase):
    @staticmethod
    def fill(day, side, size, unfilled=0):
        return {"side": side, "size": size, "unfilled_size": unfilled, "updated_at": f"2026-12-{day:02}T10:00:00Z"}

    def test_walks_back_to_the_entry(self):
        f = self.fill
        self.assertEqual(_opened_on([f(5, "sell", 10)], -10), ("2026-12-05", False))
        # added to, then partly closed
        self.assertEqual(_opened_on([f(9, "sell", 5), f(7, "buy", 5), f(5, "buy", 10)], 10), ("2026-12-05", False))
        # closed and reopened: only the latest trade counts
        self.assertEqual(_opened_on([f(1, "buy", 10), f(3, "sell", 10), f(8, "buy", 10)], 10), ("2026-12-08", False))
        # long flipped to short in one order
        self.assertEqual(_opened_on([f(1, "buy", 10), f(6, "sell", 20)], -10), ("2026-12-06", False))
        # unfilled stops are ignored; history that ends early gives a minimum
        self.assertEqual(_opened_on([f(9, "sell", 10, 10), f(7, "buy", 4)], 10), ("2026-12-07", True))
        self.assertEqual(_opened_on([], 10), (None, False))


if __name__ == "__main__":
    unittest.main()
