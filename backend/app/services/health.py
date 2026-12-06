from __future__ import annotations

import asyncio
import platform
import subprocess

from app.config import settings
from app.models import BotHealthItem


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
