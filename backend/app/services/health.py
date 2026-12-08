from __future__ import annotations

import asyncio
import platform
import subprocess
from pathlib import Path
from typing import Optional

from app.config import settings
from app.models import BotHealthItem, SystemHealth


def _parse_services() -> list[tuple[str, str]]:
    items: list[tuple[str, str]] = []
    for entry in settings.bot_services.split(","):
        entry = entry.strip()
        if not entry:
            continue
        if ":" in entry:
            name, svc = entry.split(":", 1)
            items.append((name.strip(), svc.strip()))
        else:
            items.append((entry, entry))
    return items


def _check_service_sync(name: str, service: str) -> BotHealthItem:
    if platform.system() != "Linux":
        return BotHealthItem(name=name, service=service, status="Unknown")

    try:
        res = subprocess.run(
            ["systemctl", "is-active", service],
            capture_output=True,
            text=True,
            timeout=2,
        )
        output = res.stdout.strip().lower()
        if output == "active":
            return BotHealthItem(name=name, service=service, status="Running")
        if output in ("inactive", "failed", "deactivating"):
            return BotHealthItem(name=name, service=service, status="Stopped")
    except Exception:
        pass
    return BotHealthItem(name=name, service=service, status="Unknown")


async def check_bots_health() -> list[BotHealthItem]:
    services = _parse_services()
    return await asyncio.gather(
        *(asyncio.to_thread(_check_service_sync, name, svc) for name, svc in services)
    )


def _get_system_health_sync(tunnel_url: Optional[str] = None) -> SystemHealth:
    if platform.system() != "Linux":
        return SystemHealth(tunnel_url=tunnel_url)

    cpu_temp_c: Optional[float] = None
    ram_used_mb: Optional[float] = None
    ram_total_mb: Optional[float] = None
    ram_pct: Optional[float] = None
    load_1m: Optional[float] = None
    uptime_hours: Optional[float] = None

    try:
        temp_raw = Path("/sys/class/thermal/thermal_zone0/temp").read_text(encoding="utf-8").strip()
        cpu_temp_c = round(int(temp_raw) / 1000.0, 1)
    except Exception:
        pass

    try:
        meminfo: dict[str, int] = {}
        for line in Path("/proc/meminfo").read_text(encoding="utf-8").splitlines():
            if ":" in line:
                key, val = line.split(":", 1)
                parts = val.strip().split()
                if parts and parts[0].isdigit():
                    meminfo[key] = int(parts[0])
        total_kb = meminfo.get("MemTotal", 0)
        avail_kb = meminfo.get("MemAvailable", meminfo.get("MemFree", 0))
        if total_kb > 0:
            used_kb = max(0, total_kb - avail_kb)
            ram_total_mb = round(total_kb / 1024.0, 0)
            ram_used_mb = round(used_kb / 1024.0, 0)
            ram_pct = round((used_kb / total_kb) * 100.0, 1)
    except Exception:
        pass

    try:
        load_raw = Path("/proc/loadavg").read_text(encoding="utf-8").strip().split()
        if load_raw:
            load_1m = round(float(load_raw[0]), 2)
    except Exception:
        pass

    try:
        up_raw = Path("/proc/uptime").read_text(encoding="utf-8").strip().split()
        if up_raw:
            uptime_hours = round(float(up_raw[0]) / 3600.0, 1)
    except Exception:
        pass

    return SystemHealth(
        cpu_temp_c=cpu_temp_c,
        ram_used_mb=ram_used_mb,
        ram_total_mb=ram_total_mb,
        ram_pct=ram_pct,
        load_1m=load_1m,
        uptime_hours=uptime_hours,
        tunnel_url=tunnel_url,
    )


async def get_system_health(tunnel_url: Optional[str] = None) -> SystemHealth:
    return await asyncio.to_thread(_get_system_health_sync, tunnel_url)
