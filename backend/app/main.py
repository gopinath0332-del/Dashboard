from __future__ import annotations

import asyncio
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.logging_config import setup_logging
from app.models import DashboardResponse, MarginSummary, SegmentPnlItem
from app.services.delta import fetch_delta_data
from app.services.health import check_bots_health, get_system_health
from app.services.mock_data import build_mock_dashboard
from app.services.paper import fetch_paper_trading
from app.services.pnl_history import PnlHistoryStore
from app.services.tunnel import (
    check_and_notify_tunnel_url,
    discover_cloudflare_url,
    get_current_tunnel_url,
    get_last_notified_url,
)
from app.services.zerodha import fetch_zerodha_data

IST = timezone(timedelta(hours=5, minutes=30))
setup_logging(settings.log_level, settings.log_dir)
logger = logging.getLogger("dashboard.main")
history_store = PnlHistoryStore()


def _build_segment_breakdown(positions) -> list[SegmentPnlItem]:
    buckets: dict[str, SegmentPnlItem] = {
        "MCX": SegmentPnlItem(segment="MCX", exchange="Zerodha", currency="INR", pnl=0.0, position_count=0),
        "OPTIONS": SegmentPnlItem(segment="OPTIONS", exchange="Zerodha", currency="INR", pnl=0.0, position_count=0),
        "STOCKS": SegmentPnlItem(segment="STOCKS", exchange="Zerodha", currency="INR", pnl=0.0, position_count=0),
        "CRYPTO": SegmentPnlItem(segment="CRYPTO", exchange="Delta", currency="USD", pnl=0.0, position_count=0),
    }
    for pos in positions:
        item = buckets.get(pos.segment)
        if item:
            item.pnl = round(item.pnl + pos.total_pnl, 2)
            item.position_count += 1
    return list(buckets.values())


async def _sample_pnl_loop() -> None:
    last_cleanup_date = ""
    # A failed fetch reports 0; keep the day's last real value instead so 0 never lands in history.
    z_pnl = 0.0
    d_equity: float | None = None
    while True:
        try:
            if not settings.mock_mode:
                now = datetime.now(IST)
                today_str = now.strftime("%Y-%m-%d")
                if today_str != last_cleanup_date:
                    deleted = history_store.cleanup_old_records()
                    if deleted:
                        logger.info("Cleaned up %d old PnL snapshot rows", deleted)
                    last_cleanup_date = today_str
                    z_pnl = 0.0

                # Zerodha trades 09:00 - 23:55 IST; Delta trades 24/7
                in_indian_hours = (9, 0) <= (now.hour, now.minute) <= (23, 55)
                if in_indian_hours:
                    dash = await _live_dashboard()
                    ok = {a.exchange for a in dash.auth_statuses if a.status == "Authenticated"}
                    if "Zerodha" in ok:
                        z_pnl = dash.zerodha_pnl.day
                    d_margin = next((m for m in dash.margins if m.exchange == "Delta"), None)
                    if "Delta" in ok and d_margin:
                        d_equity = d_margin.total + dash.delta_pnl.unrealized
                else:
                    d_auth, d_summary, d_margin, *_ = await fetch_delta_data()
                    if d_auth.status == "Authenticated" and d_margin:
                        d_equity = d_margin.total + d_summary.unrealized

                history_store.record_snapshot(z_pnl, d_equity)
                logger.debug("Recorded PnL snapshot: zerodha=%.2f delta_equity=%s", z_pnl, d_equity)
        except Exception:
            logger.exception("Error in background PnL sampler")

        await asyncio.sleep(max(15, settings.pnl_sample_interval_seconds))


async def _watch_cloudflare_tunnel_loop() -> None:
    while True:
        try:
            await check_and_notify_tunnel_url()
        except Exception:
            logger.exception("Error in Cloudflare tunnel watcher")

        await asyncio.sleep(max(10, settings.cloudflare_url_check_interval_seconds))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info(
        "Starting Trading Command Center (mode=%s, sample_interval=%ss)",
        "MOCK" if settings.mock_mode else "LIVE",
        settings.pnl_sample_interval_seconds,
    )
    pnl_task = asyncio.create_task(_sample_pnl_loop())
    tunnel_task = asyncio.create_task(_watch_cloudflare_tunnel_loop())
    try:
        yield
    finally:
        logger.info("Shutting down Trading Command Center")
        pnl_task.cancel()
        tunnel_task.cancel()


app = FastAPI(title="Trading Command Center API", version="1.0.0", lifespan=lifespan)


@app.get("/api/health")
async def api_health() -> dict[str, str]:
    return {"status": "ok", "mode": "MOCK" if settings.mock_mode else "LIVE"}


@app.get("/api/tunnel")
async def api_tunnel() -> dict[str, object]:
    current_url = await discover_cloudflare_url()
    return {
        "url": current_url,
        "last_notified_url": get_last_notified_url(),
    }


@app.get("/api/dashboard", response_model=DashboardResponse)
async def get_dashboard() -> DashboardResponse:
    if settings.mock_mode:
        return build_mock_dashboard()
    return await _live_dashboard()


# Every open tab polls every 5-10s and the exchange keys are the bots' own (shared rate limit),
# so all callers share one fetch per CACHE_SECONDS; the lock also stops slow fetches piling up.
CACHE_SECONDS = 5.0
_cache: tuple[float, DashboardResponse | None] = (float("-inf"), None)
_cache_lock = asyncio.Lock()


async def _live_dashboard() -> DashboardResponse:
    global _cache
    async with _cache_lock:
        fetched_at, cached = _cache
        if cached is None or time.monotonic() - fetched_at >= CACHE_SECONDS:
            cached = await _build_live_dashboard()
            _cache = (time.monotonic(), cached)
        return cached


async def _build_live_dashboard() -> DashboardResponse:
    (
        (z_auth, z_pnl, z_margin, z_pos, z_holdings, z_ord, z_quotes),
        (d_auth, d_pnl, d_margin, d_pos, d_ord),
        bots,
        sys_health,
        paper,
    ) = await asyncio.gather(
        fetch_zerodha_data(),
        fetch_delta_data(),
        check_bots_health(),
        get_system_health(get_current_tunnel_url()),
        fetch_paper_trading(),
    )

    margins: list[MarginSummary] = []
    if z_margin:
        margins.append(z_margin)
    if d_margin:
        margins.append(d_margin)

    history_store.fill_holding_days(z_pos)
    all_positions = [*z_pos, *d_pos]
    # Both exchanges send IST "YYYY-MM-DD HH:MM:SS"; keep only today's orders so old Delta history doesn't fill the feed.
    today_ist = datetime.now(IST).strftime("%Y-%m-%d")
    all_orders = [o for o in [*z_ord, *d_ord] if o.timestamp.startswith(today_ist)]
    all_orders.sort(key=lambda o: o.timestamp, reverse=True)

    return DashboardResponse(
        mode="LIVE",
        updated_at=datetime.now(IST).isoformat(timespec="seconds"),
        auth_statuses=[z_auth, d_auth],
        zerodha_pnl=z_pnl,
        delta_pnl=d_pnl,
        nifty=next((q for q in z_quotes if q.symbol == "NIFTY 50"), None),
        commodities=[q for q in z_quotes if q.symbol != "NIFTY 50"],
        margins=margins,
        bot_health=bots,
        system_health=sys_health,
        positions=all_positions,
        holdings=z_holdings,
        orders=all_orders[:60],
        segment_breakdown=_build_segment_breakdown(all_positions),
        pnl_history=history_store.get_today_history(),
        paper=paper,
    )


# Serve built React frontend in production (Pi single-server mode)
_FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _FRONTEND_DIST.is_dir():
    assets_dir = _FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        return FileResponse(_spa_file(_FRONTEND_DIST, full_path))


def _spa_file(dist: Path, full_path: str) -> Path:
    """A file inside dist, else index.html: `..` or an absolute path must never escape dist."""
    candidate = (dist / full_path).resolve()
    if candidate.is_relative_to(dist.resolve()) and candidate.is_file():
        return candidate
    return dist / "index.html"
