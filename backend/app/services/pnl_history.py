from __future__ import annotations

import logging
import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from app.config import settings
from app.models import DailyPnlItem, PnlPoint, PositionItem

logger = logging.getLogger("dashboard.pnl_history")
IST = timezone(timedelta(hours=5, minutes=30))
# Zerodha's close and peak come only from 09:00-23:55 IST rows (timestamp is "YYYY-MM-DDTHH:MM:SS+05:30");
# rows outside those hours carry no Zerodha data. PnlChart.tsx applies the same window.
_IN_ZERODHA_HOURS = "substr(timestamp, 12, 5) BETWEEN '09:00' AND '23:55'"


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
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS position_open_dates (
                    position TEXT PRIMARY KEY,
                    opened_on TEXT NOT NULL,
                    at_least INTEGER NOT NULL
                );
                """
            )
            # Databases created before delta_equity existed need the column added.
            cols = {r[1] for r in conn.execute("PRAGMA table_info(pnl_snapshots);")}
            if "delta_equity" not in cols:
                conn.execute("ALTER TABLE pnl_snapshots ADD COLUMN delta_equity REAL;")
            if conn.execute("PRAGMA user_version;").fetchone()[0] < 1:
                self._drop_since_entry_rows(conn)
                conn.execute("PRAGMA user_version = 1;")

    @staticmethod
    def _drop_since_entry_rows(conn: sqlite3.Connection) -> None:
        """One-time cleanup: rows from before the day-PnL fix hold PnL since entry, so a carried
        position repeated on every day. The fixed sampler is the first to write delta_equity."""
        # shortcut: if Delta never authenticated after the fix, its Zerodha-only rows go too.
        deleted = conn.execute(
            """
            DELETE FROM pnl_snapshots
            WHERE id < COALESCE(
                (SELECT MIN(id) FROM pnl_snapshots WHERE delta_equity IS NOT NULL),
                (SELECT MAX(id) + 1 FROM pnl_snapshots),
                0
            );
            """
        ).rowcount
        if deleted:
            logger.info("Removed %d PnL rows recorded before the day-PnL fix", deleted)

    def record_snapshot(self, zerodha_day_pnl: float, delta_equity: float | None) -> None:
        """zerodha_day_pnl is already since the previous close; Delta has no such field, so its
        day PnL is equity now minus the last equity recorded on an earlier day."""
        now = datetime.now(IST)
        trade_date = now.strftime("%Y-%m-%d")
        ts = now.isoformat(timespec="seconds")
        with self._connect() as conn:
            delta_pnl = 0.0
            if delta_equity is not None:
                # shortcut: deposits/withdrawals on Delta count as PnL for that day; subtract
                # wallet transfers here if they start to distort the history.
                row = conn.execute(
                    """
                    SELECT delta_equity FROM pnl_snapshots
                    WHERE delta_equity IS NOT NULL AND trade_date < ?
                    ORDER BY id DESC LIMIT 1;
                    """,
                    (trade_date,),
                ).fetchone() or conn.execute(
                    # No earlier day yet (first run): measure from today's first equity sample.
                    """
                    SELECT delta_equity FROM pnl_snapshots
                    WHERE delta_equity IS NOT NULL AND trade_date = ?
                    ORDER BY id ASC LIMIT 1;
                    """,
                    (trade_date,),
                ).fetchone()
                delta_pnl = delta_equity - row[0] if row else 0.0
            conn.execute(
                """
                INSERT INTO pnl_snapshots (trade_date, timestamp, zerodha_pnl, delta_pnl, delta_equity)
                VALUES (?, ?, ?, ?, ?);
                """,
                (
                    trade_date,
                    ts,
                    round(zerodha_day_pnl, 2),
                    round(delta_pnl, 2),
                    None if delta_equity is None else round(delta_equity, 4),
                ),
            )

    def fill_holding_days(self, positions: list[PositionItem]) -> None:
        """Kite dates only today's entries, so remember them and fill holding_days in on later days.

        Rows are never deleted: a new entry overwrites the old one, and an expired token (no positions) loses nothing.
        """
        today = datetime.now(IST).date()
        with self._connect() as conn:
            saved = {r[0]: (r[1], bool(r[2])) for r in conn.execute("SELECT * FROM position_open_dates;")}
            for pos in positions:
                key = f"{pos.symbol}|{pos.product}|{pos.side}"
                if pos.holding_days is not None:
                    row = ((today - timedelta(days=pos.holding_days)).isoformat(), False)
                else:
                    # Carried in before we ever saw it: it is at least from yesterday.
                    row = saved.get(key) or ((today - timedelta(days=1)).isoformat(), True)
                    pos.holding_days = (today - date.fromisoformat(row[0])).days
                    pos.holding_days_at_least = row[1]
                if saved.get(key) != row:
                    conn.execute("INSERT OR REPLACE INTO position_open_dates VALUES (?, ?, ?);", (key, *row))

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
                    agg.trade_date,
                    COALESCE(z.zerodha_pnl, 0),
                    d.delta_pnl,
                    COALESCE(agg.z_peak, 0),
                    agg.d_peak,
                    agg.cnt
                FROM (
                    SELECT
                        trade_date,
                        MAX(CASE WHEN {in_hours} THEN id END) AS z_id,
                        MAX(id) AS d_id,
                        MAX(CASE WHEN {in_hours} THEN zerodha_pnl END) AS z_peak,
                        MAX(delta_pnl) AS d_peak,
                        COUNT(*) AS cnt
                    FROM pnl_snapshots
                    WHERE trade_date >= ?
                    GROUP BY trade_date
                ) agg
                LEFT JOIN pnl_snapshots z ON z.id = agg.z_id
                JOIN pnl_snapshots d ON d.id = agg.d_id
                ORDER BY agg.trade_date ASC;
                """.format(in_hours=_IN_ZERODHA_HOURS),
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
