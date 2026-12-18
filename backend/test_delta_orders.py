"""Run from backend/: ./venv/bin/python -m unittest test_delta_orders"""
import unittest

from app.services.delta import _find_stop, _to_order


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
    def test_picks_nearest_waiting_stop_loss(self):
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
        self.assertEqual(_find_stop(orders, "WLDUSD", 10, 0.2215), (0.2, True))
        self.assertEqual(_find_stop(orders, "WLDUSD", -10, 0.2215), (0.23, False))  # short exits with a buy
        self.assertEqual(_find_stop(orders, "ZECUSD", 10, 600), (None, False))


if __name__ == "__main__":
    unittest.main()
