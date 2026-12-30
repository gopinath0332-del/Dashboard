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


class PnlSnapshots(unittest.TestCase):
    def test_delta_day_pnl_is_equity_change_since_previous_day(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = PnlHistoryStore(str(Path(tmp, "h.db")))
            now = main.datetime.now(main.IST)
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
            self.assertEqual([p.delta_pnl for p in store.get_today_history()], [20.0, 20.0, 0.0])

            store.record_snapshot(0.0, 3015.5)
            self.assertEqual(store.get_today_history()[-1].delta_pnl, 15.5)

    def test_first_day_measures_from_first_equity_sample(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = PnlHistoryStore(str(Path(tmp, "h.db")))
            store.record_snapshot(0.0, 2500.0)
            store.record_snapshot(0.0, 2490.0)
            self.assertEqual(store.get_today_history()[-1].delta_pnl, -10.0)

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
            PnlHistoryStore(str(db))
            with sqlite3.connect(db) as conn:
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM pnl_snapshots").fetchone()[0], 0)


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
