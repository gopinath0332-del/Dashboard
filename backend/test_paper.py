"""Run from backend/: ./venv/bin/python -m unittest test_paper"""
import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from app.services.paper import IST, read_paper_trading

FUTURE = {"contract": "CRUDEOILM27JANFUT", "type": "SELL", "lots": 2, "entryPrice": 5000.0, "exitPrice": 4950.0,
          "tradingCharge": 100.0, "pnlAmount": 900.0, "notes": "Paper trade. Entry 18:05:00, exit 19:00:00 by square-off."}
BOUGHT = {"contract": "CRUDEOILM27JAN5000CE", "lots": 5, "buy": 200.0, "bought": "2026-12-29T18:05:02+05:30"}
SOLD = {**BOUGHT, "sell": 220.0, "sold": "2026-12-29T19:00:03+05:30", "reason": "STOP_LOSS"}


class PaperTrades(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.today = datetime.now(IST).strftime("%Y-%m-%d")

    def save(self, kind, day, data):
        path = self.folder / kind / f"{day}.json"
        path.parent.mkdir(exist_ok=True)
        path.write_text(data if isinstance(data, str) else json.dumps(data))

    def test_futures_skip_live_evenings(self):
        self.save("journal", "2026-12-28", [FUTURE])
        self.save("journal", "2026-12-29", [{**FUTURE, "notes": "Live mode, estimated fills: check Kite."}])
        [t] = read_paper_trading(self.folder).trades
        self.assertEqual((t.date, t.side, t.net_pnl, t.status), ("2026-12-28", "SELL", 900.0, "CLOSED"))

    def test_options_closed_open_and_missed(self):
        self.save("days", "2026-12-29", {"status": "done", "contract": "X", "high": 5000, "low": 4950, "lots": 0})
        self.save("options", "2026-12-29", {"1": SOLD, "2": {"missed": "0 lots at 1% risk"}, "3": BOUGHT})
        self.save("days", self.today, {"status": "running", "contract": "X"})
        self.save("options", self.today, {"1": BOUGHT})
        paper = read_paper_trading(self.folder)
        by_id = {t.id: t for t in paper.trades}
        # buy 10,000, sell 11,000: (40 + 10.5 + 0.021) * 1.18 + 5.5 + 0.3 = 65.41
        self.assertEqual(by_id["OPTION-2026-12-29-1"].net_pnl, 934.59)
        self.assertEqual(by_id["OPTION-2026-12-29-2"].status, "MISSED")
        self.assertEqual(by_id["OPTION-2026-12-29-3"].status, "MISSED")  # that evening is over
        self.assertEqual(paper.trades[0].status, "OPEN")
        self.assertEqual((paper.evening.date, paper.evening.status), (self.today, "running"))

    def test_bad_file_is_named_and_the_rest_still_shows(self):
        self.save("journal", "2026-12-28", [FUTURE])
        self.save("journal", "2026-12-29", "{broken")
        paper = read_paper_trading(self.folder)
        self.assertEqual(len(paper.trades), 1)
        self.assertIn("journal/2026-12-29.json", paper.error)

    def test_missing_folder(self):
        self.assertIn("MCX_APP_PATH", read_paper_trading(self.folder / "nope").error)


if __name__ == "__main__":
    unittest.main()
