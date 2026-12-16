"""Run from backend/: ./venv/bin/python -m unittest test_main"""
import asyncio
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import main
from app.services.pnl_history import PnlHistoryStore


class SpaFile(unittest.TestCase):
    def test_paths_never_escape_dist(self):
        with tempfile.TemporaryDirectory() as tmp:
            dist = Path(tmp, "dist")
            (dist / "assets").mkdir(parents=True)
            (dist / "index.html").write_text("index")
            (dist / "assets" / "app.js").write_text("js")
            Path(tmp, "secret.env").write_text("KEY=1")
            index = dist / "index.html"
            self.assertEqual(main._spa_file(dist, "assets/app.js"), (dist / "assets" / "app.js").resolve())
            self.assertEqual(main._spa_file(dist, ""), index)
            self.assertEqual(main._spa_file(dist, "../secret.env"), index)  # what /..%2fsecret.env decodes to
            self.assertEqual(main._spa_file(dist, f"{tmp}/secret.env"), index)  # absolute path
            self.assertEqual(main._spa_file(dist, "positions"), index)  # SPA route


class DailyHistory(unittest.TestCase):
    def test_zerodha_close_and_peak_ignore_out_of_hours_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = PnlHistoryStore(str(Path(tmp, "h.db")))
            day = main.datetime.now(main.IST).strftime("%Y-%m-%d")
            rows = [("08:59", 0.0, 5.0), ("10:00", -3000.0, 6.0), ("15:30", -2500.0, 7.0),
                    ("23:55", -2600.0, 8.0), ("23:57", 0.0, 9.0)]
            with sqlite3.connect(store.db_path) as conn:
                conn.executemany(
                    "INSERT INTO pnl_snapshots (trade_date, timestamp, zerodha_pnl, delta_pnl) VALUES (?, ?, ?, ?)",
                    [(day, f"{day}T{t}:00+05:30", z, d) for t, z, d in rows],
                )
            [item] = store.get_daily_history(90)
            self.assertEqual(item.zerodha_pnl, -2600.0)  # last row inside 09:00-23:55, not the 23:57 zero
            self.assertEqual(item.zerodha_peak, -2500.0)  # the 08:59 zero is not a peak
            self.assertEqual(item.delta_pnl, 9.0)  # Delta trades 24/7: last row of the day
            self.assertEqual(item.samples, 5)


class LiveDashboardCache(unittest.TestCase):
    def test_concurrent_polls_share_one_fetch(self):
        calls = 0

        async def build():
            nonlocal calls
            calls += 1
            await asyncio.sleep(0.01)
            return object()

        async def run():
            return await asyncio.gather(*(main._live_dashboard() for _ in range(3)))

        with patch.object(main, "_build_live_dashboard", build), \
             patch.object(main, "_cache", (float("-inf"), None)), \
             patch.object(main, "_cache_lock", asyncio.Lock()):
            results = asyncio.run(run())
        self.assertEqual(calls, 1)
        self.assertTrue(results[0] is results[1] is results[2])


if __name__ == "__main__":
    unittest.main()
