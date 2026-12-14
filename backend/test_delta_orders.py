"""Run from backend/: ./venv/bin/python -m unittest test_delta_orders"""
import unittest

from app.services.delta import _to_order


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


if __name__ == "__main__":
    unittest.main()
