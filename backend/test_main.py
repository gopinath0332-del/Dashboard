"""Run from backend/: ./venv/bin/python -m unittest test_main"""
import asyncio
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import main
from app.models import PositionItem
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

    def test_delta_day_pnl_is_equity_change_since_previous_day(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = PnlHistoryStore(str(Path(tmp, "h.db")))
            now = main.datetime.now(main.IST)
            today = now.strftime("%Y-%m-%d")
            yday = (now - main.timedelta(days=1)).strftime("%Y-%m-%d")
            with sqlite3.connect(store.db_path) as conn:
                conn.execute(
                    "INSERT INTO pnl_snapshots (trade_date, timestamp, zerodha_pnl, delta_pnl, delta_equity)"
                    " VALUES (?, ?, 0, 0, 3000.0)",
                    (yday, f"{yday}T23:59:00+05:30"),
                )
            # A position carried from yesterday with +$500 lifetime UPNL moves +$20 today: equity 3020.
            store.record_snapshot(0.0, 3020.0)
            # It closes: UPNL becomes realized in the balance, equity unchanged, so no fake swing.
            store.record_snapshot(0.0, 3020.0)
            store.record_snapshot(0.0, None)  # Delta fetch failed: no equity, baseline untouched
            [_, item] = store.get_daily_history(90)
            self.assertEqual(item.date, today)
            self.assertEqual(item.delta_pnl, 0.0)  # last row had no equity

            store.record_snapshot(0.0, 3015.5)
            [_, item] = store.get_daily_history(90)
            self.assertEqual(item.delta_pnl, 15.5)
            self.assertEqual(item.delta_peak, 20.0)

    def test_first_day_measures_from_first_equity_sample(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = PnlHistoryStore(str(Path(tmp, "h.db")))
            store.record_snapshot(0.0, 2500.0)
            store.record_snapshot(0.0, 2490.0)
            [item] = store.get_daily_history(90)
            self.assertEqual(item.delta_pnl, -10.0)

    def test_old_database_gets_equity_column(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp, "h.db")
            with sqlite3.connect(db) as conn:
                conn.execute("CREATE TABLE pnl_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, trade_date TEXT"
                             " NOT NULL, timestamp TEXT NOT NULL, zerodha_pnl REAL NOT NULL, delta_pnl REAL NOT NULL)")
            PnlHistoryStore(str(db)).record_snapshot(100.0, 1000.0)

    def test_rows_from_before_the_fix_are_removed_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp, "h.db")
            store = PnlHistoryStore(str(db))
            insert = ("INSERT INTO pnl_snapshots (trade_date, timestamp, zerodha_pnl, delta_pnl, delta_equity)"
                      " VALUES (?, ?, ?, 0, ?)")
            with sqlite3.connect(db) as conn:
                conn.execute("PRAGMA user_version = 0")  # as on a Pi that ran the fix before this cleanup
                conn.execute(insert, ("2026-12-15", "2026-12-15T23:55:00+05:30", 15100.0, None))  # since entry
                conn.execute(insert, ("2026-12-16", "2026-12-16T10:00:00+05:30", 17300.0, None))  # since entry
                conn.execute(insert, ("2026-12-16", "2026-12-16T23:00:00+05:30", 3000.0, 2900.0))  # fixed sampler
                conn.execute(insert, ("2026-12-16", "2026-12-16T23:01:00+05:30", 3100.0, None))  # Delta fetch gap
            PnlHistoryStore(str(db))
            PnlHistoryStore(str(db))  # second start must not delete again
            with sqlite3.connect(db) as conn:
                kept = [r[0] for r in conn.execute("SELECT zerodha_pnl FROM pnl_snapshots ORDER BY id")]
            self.assertEqual(kept, [3000.0, 3100.0])

    def test_cleanup_without_fixed_rows_removes_all_old_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp, "h.db")
            with sqlite3.connect(db) as conn:
                conn.execute("CREATE TABLE pnl_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, trade_date TEXT"
                             " NOT NULL, timestamp TEXT NOT NULL, zerodha_pnl REAL NOT NULL, delta_pnl REAL NOT NULL)")
                conn.execute("INSERT INTO pnl_snapshots (trade_date, timestamp, zerodha_pnl, delta_pnl)"
                             " VALUES ('2026-12-15', '2026-12-15T23:55:00+05:30', 15100.0, 300.0)")
            store = PnlHistoryStore(str(db))
            self.assertEqual(store.get_daily_history(9999), [])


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


class HoldingDays(unittest.TestCase):
    def test_entry_date_is_remembered(self):
        def held(days=None):
            pos = PositionItem(
                id="1", exchange="Zerodha", segment="MCX", bot_name="", symbol="GOLD", side="LONG", quantity=1,
                entry_price=1, ltp=1, realized_pnl=0, unrealized_pnl=0, total_pnl=0, pnl_pct=0, currency="INR",
                holding_days=days,
            )
            store.fill_holding_days([pos])
            return pos.holding_days, pos.holding_days_at_least

        with tempfile.TemporaryDirectory() as tmp:
            store = PnlHistoryStore(str(Path(tmp, "t.db")))
            self.assertEqual(held(), (1, True))  # carried in before the dashboard saw it
            self.assertEqual(held(3), (3, False))  # a dated entry replaces it
            store.fill_holding_days([])  # expired token: nothing is lost
            self.assertEqual(held(), (3, False))
            self.assertEqual(held(0), (0, False))  # re-entered today


if __name__ == "__main__":
    unittest.main()
