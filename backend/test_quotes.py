"""Run from backend/: ./venv/bin/python -m unittest test_quotes"""
import unittest
from datetime import date

from app.services.zerodha import _pick_mcx_contract


def fut(symbol: str, expiry: date) -> dict:
    return {"name": "CRUDEOILM", "instrument_type": "FUT", "tradingsymbol": symbol, "expiry": expiry}


class PickMcxContract(unittest.TestCase):
    rows = [
        fut("FEB", date(2027, 2, 19)),
        fut("NOV", date(2026, 11, 18)),
        fut("DEC", date(2026, 12, 18)),
        fut("JAN", date(2027, 1, 19)),
    ]

    def pick(self, today=date(2026, 12, 14), held=frozenset(), name="CRUDEOILM"):
        return _pick_mcx_contract(self.rows, name, today, set(held))

    def test_nearest_unexpired(self):
        self.assertEqual(self.pick(), "DEC")
        self.assertEqual(self.pick(today=date(2026, 12, 18)), "DEC")
        self.assertEqual(self.pick(today=date(2026, 12, 19)), "JAN")

    def test_open_position_wins(self):
        self.assertEqual(self.pick(held={"JAN"}), "JAN")

    def test_none_found(self):
        self.assertIsNone(self.pick(name="GOLDPETAL"))


if __name__ == "__main__":
    unittest.main()
