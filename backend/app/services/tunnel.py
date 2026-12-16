from __future__ import annotations

import asyncio
import logging
import re
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

import httpx

from app.config import settings

IST = timezone(timedelta(hours=5, minutes=30))
logger = logging.getLogger("dashboard.tunnel")

_TRYCLOUDFLARE_RE = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")
_last_notified_url: Optional[str] = None
_current_url: Optional[str] = None
_warned_missing_url: bool = False
_warned_missing_webhook: bool = False


def get_current_tunnel_url() -> Optional[str]:
    """The URL the watcher loop last discovered: the live one, whether or not Discord got it."""
    return _current_url


def _state_file_path() -> Path:
    return Path(settings.cloudflare_state_file)


def get_last_notified_url() -> Optional[str]:
    global _last_notified_url
    if _last_notified_url:
        return _last_notified_url
    path = _state_file_path()
    if path.is_file():
        val = path.read_text(encoding="utf-8").strip()
        if val:
            _last_notified_url = val
            return val
    return None


def _save_last_notified_url(url: str) -> None:
    global _last_notified_url
    _last_notified_url = url
    path = _state_file_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(url, encoding="utf-8")


async def _fetch_url_from_metrics(client: httpx.AsyncClient) -> Optional[str]:
    base = settings.cloudflare_metrics_url.strip().rstrip("/")
    if not base:
        return None

    # Not connected to Cloudflare yet: the hostname would not resolve, so do not report it.
    try:
        if (await client.get(f"{base}/ready")).status_code != 200:
            return None
    except Exception:
        return None

    # 1. Newer cloudflared versions expose /quicktunnel JSON: {"hostname":"...trycloudflare.com"}
    try:
        resp = await client.get(f"{base}/quicktunnel")
        if resp.status_code == 200:
            data = resp.json()
            hostname = str(data.get("hostname", "")).strip()
            if hostname:
                url = hostname if hostname.startswith("https://") else f"https://{hostname}"
                if _TRYCLOUDFLARE_RE.fullmatch(url):
                    return url
    except Exception:
        pass

    # 2. Fallback to /metrics text output
    try:
        resp = await client.get(f"{base}/metrics")
        if resp.status_code == 200:
            matches = _TRYCLOUDFLARE_RE.findall(resp.text)
            if matches:
                return matches[-1]
    except Exception:
        pass

    return None


def _extract_latest_url_from_text(text: str) -> Optional[str]:
    matches = _TRYCLOUDFLARE_RE.findall(text or "")
    return matches[-1] if matches else None


def _fetch_url_from_journalctl_sync() -> Optional[str]:
    services = [s.strip() for s in settings.cloudflare_tunnel_services.split(",") if s.strip()]
    commands: list[list[str]] = [
        ["journalctl", "-u", svc, "-n", "120", "--no-pager", "-o", "cat"] for svc in services
    ]
    commands.append(["journalctl", "-t", "cloudflared", "-n", "120", "--no-pager", "-o", "cat"])

    for cmd in commands:
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=4)
            if proc.returncode == 0 and proc.stdout:
                url = _extract_latest_url_from_text(proc.stdout)
                if url:
                    return url
        except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
            return None
    return None


def _fetch_url_from_log_file_sync() -> Optional[str]:
    candidates: list[Path] = []
    if settings.cloudflare_log_file.strip():
        candidates.append(Path(settings.cloudflare_log_file.strip()))
    candidates.extend(
        [
            Path("/var/log/cloudflared.log"),
            Path("/tmp/cloudflared.log"),
            Path("logs/cloudflared.log"),
        ]
    )

    for path in candidates:
        if path.is_file():
            try:
                content = path.read_text(encoding="utf-8", errors="ignore")
                url = _extract_latest_url_from_text(content[-32768:])
                if url:
                    return url
            except OSError:
                continue
    return None


async def discover_cloudflare_url() -> Optional[str]:
    """Discover the active trycloudflare.com URL via metrics endpoint, journalctl, or log file."""
    if settings.cloudflare_metrics_url.strip():
        # Metrics is the only live source: the journal and log files still hold the previous
        # run's URL right after a restart, which is how dead links reached Discord.
        async with httpx.AsyncClient(timeout=4.0) as client:
            return await _fetch_url_from_metrics(client)

    url = await asyncio.to_thread(_fetch_url_from_journalctl_sync)
    if url:
        return url

    return await asyncio.to_thread(_fetch_url_from_log_file_sync)


async def send_discord_tunnel_notification(url: str) -> bool:
    global _warned_missing_webhook
    webhook_url = settings.discord_webhook_url.strip()
    if not webhook_url:
        if not _warned_missing_webhook:
            logger.warning("DISCORD_WEBHOOK_URL is not set in backend/.env; tunnel URL %s not sent", url)
            _warned_missing_webhook = True
        return False

    now_str = datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST")
    payload = {
        "username": "Trading Dashboard",
        "embeds": [
            {
                "title": "Cloudflare Tunnel URL Updated",
                "description": f"Dashboard is live at:\n**{url}**",
                "url": url,
                "color": 0x10B981,
                "fields": [
                    {
                        "name": "Mode",
                        "value": "MOCK" if settings.mock_mode else "LIVE",
                        "inline": True,
                    },
                    {
                        "name": "Updated",
                        "value": now_str,
                        "inline": True,
                    },
                ],
            }
        ],
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(webhook_url, json=payload)
            if resp.status_code in (200, 204):
                logger.info("Sent Cloudflare tunnel URL to Discord: %s", url)
                return True
            logger.warning(
                "Discord webhook returned HTTP %s: %s", resp.status_code, resp.text[:200]
            )
            return False
    except Exception as exc:
        logger.warning("Failed to send Discord tunnel notification: %s", exc)
        return False


async def check_and_notify_tunnel_url(force: bool = False) -> Optional[str]:
    """Check current Cloudflare URL and notify Discord if it changed (or if force=True)."""
    global _warned_missing_url, _current_url

    current_url = await discover_cloudflare_url()
    _current_url = current_url
    if not current_url:
        if not _warned_missing_url:
            logger.warning(
                "Cloudflare tunnel URL not found via metrics (%s), journalctl, or log files",
                settings.cloudflare_metrics_url,
            )
            _warned_missing_url = True
        return None

    _warned_missing_url = False
    last_url = get_last_notified_url()
    if force or current_url != last_url:
        sent = await send_discord_tunnel_notification(current_url)
        if sent:
            _save_last_notified_url(current_url)
    return current_url
