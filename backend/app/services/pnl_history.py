from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.config import settings
from app.models import DailyPnlItem, PnlPoint

IST = timezone(timedelta(hours=5, minutes=30))


class PnlHistoryStore:
    """Lightweight SQLite (WAL) store for 60-second intraday PnL snapshots."""

    def __init__(self, db_path: str | None = None) -> None:
        self.db_path = Path(db_path or settings.sqlite_db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=5)
        conn.execute("PRAGMA journal_mode=WAL;")
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pnl_snapshots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    trade_date TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    zerodha_pnl REAL NOT NULL,
                    delta_pnl REAL NOT NULL
                );
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_pnl_trade_date ON pnl_snapshots (trade_date);"
            )

    def record_snapshot(self, zerodha_pnl: float, delta_pnl: float) -> None:
        now = datetime.now(IST)
        trade_date = now.strftime("%Y-%m-%d")
        ts = now.isoformat(timespec="seconds")
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO pnl_snapshots (trade_date, timestamp, zerodha_pnl, delta_pnl)
                VALUES (?, ?, ?, ?);
                """,
                (trade_date, ts, round(zerodha_pnl, 2), round(delta_pnl, 2)),
            )

    def get_today_history(self) -> list[PnlPoint]:
        today = datetime.now(IST).strftime("%Y-%m-%d")
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT timestamp, zerodha_pnl, delta_pnl
                FROM pnl_snapshots
                WHERE trade_date = ?
                ORDER BY id ASC;
                """,
                (today,),
            ).fetchall()
        return [
            PnlPoint(timestamp=r[0], zerodha_pnl=r[1], delta_pnl=r[2])
            for r in rows
        ]

    def get_daily_history(self, days: int = 90) -> list[DailyPnlItem]:
        cutoff = (datetime.now(IST) - timedelta(days=days)).strftime("%Y-%m-%d")
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    s.trade_date,
                    s.zerodha_pnl,
                    s.delta_pnl,
                    agg.z_peak,
                    agg.d_peak,
                    agg.cnt
                FROM pnl_snapshots s
                INNER JOIN (
                    SELECT
                        trade_date,
                        MAX(id) AS max_id,
                        MAX(zerodha_pnl) AS z_peak,
                        MAX(delta_pnl) AS d_peak,
                        COUNT(*) AS cnt
                    FROM pnl_snapshots
                    WHERE trade_date >= ?
                    GROUP BY trade_date
                ) agg ON s.id = agg.max_id
                ORDER BY s.trade_date ASC;
                """,
                (cutoff,),
            ).fetchall()
        return [
            DailyPnlItem(
                date=r[0],
                zerodha_pnl=round(float(r[1]), 2),
                delta_pnl=round(float(r[2]), 2),
                zerodha_peak=round(float(r[3]), 2),
                delta_peak=round(float(r[4]), 2),
                samples=int(r[5]),
            )
            for r in rows
        ]

    def cleanup_old_records(self) -> int:
        cutoff = (datetime.now(IST) - timedelta(days=settings.pnl_retention_days)).strftime(
            "%Y-%m-%d"
        )
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM pnl_snapshots WHERE trade_date < ?;",
                (cutoff,),
            )
            return cur.rowcount
