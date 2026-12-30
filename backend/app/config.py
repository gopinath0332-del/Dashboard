from __future__ import annotations

import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Optional

from dotenv import dotenv_values
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    mock_mode: bool = True
    pnl_sample_interval_seconds: int = 60
    pnl_retention_days: int = 90
    sqlite_db_path: str = "data/pnl_history.db"
    log_level: str = "INFO"
    log_dir: str = "logs"

    zerodha_app_path: str = ""
    zerodha_env_file: str = ""
    zerodha_token_file: str = ""
    zerodha_api_key: str = ""
    zerodha_access_token: str = ""

    delta_app_path: str = ""
    delta_env_file: str = ""
    delta_api_key: str = ""
    delta_api_secret: str = ""
    delta_base_url: str = "https://api.india.delta.exchange"

    # mcx-comm bot folder; its paper trades are read from data/crude_orb
    mcx_app_path: str = "/home/pi/mcx-comm"

    bot_services: str = (
        "Zerodha-MCX:crude-orb.timer,"
        "Zerodha-Options:nifty-strike-engine,"
        "Zerodha-Stocks:nifty-portfolio.timer,"
        "Delta-Crypto:delta-bot"
    )

    # Set DISCORD_WEBHOOK_URL in backend/.env; empty disables tunnel notifications.
    discord_webhook_url: str = ""
    cloudflare_metrics_url: str = "http://127.0.0.1:20241"
    cloudflare_tunnel_services: str = "cloudflared,cloudflared-tunnel,trading-tunnel"
    cloudflare_log_file: str = ""
    cloudflare_url_check_interval_seconds: int = 30
    cloudflare_state_file: str = "data/last_tunnel_url.txt"


settings = Settings()


def _read_env_file(path: Path) -> dict[str, str]:
    if not path.is_file():
        return {}
    raw = dotenv_values(path)
    return {k: v for k, v in raw.items() if k and v is not None}


def _first_present(mapping: dict[str, str], keys: tuple[str, ...]) -> Optional[str]:
    for key in keys:
        val = mapping.get(key)
        if val and val.strip():
            return val.strip()
    return None


def _read_token_from_file(path: Path) -> tuple[Optional[str], Optional[str]]:
    """Read access_token (and optional api_key) from txt or json file."""
    if not path.is_file():
        return None, None
    text = path.read_text(encoding="utf-8").strip()
    if not text:
        return None, None
    if path.suffix.lower() == ".json":
        try:
            data = json.loads(text)
            if isinstance(data, dict):
                token = _first_present(
                    {k: str(v) for k, v in data.items() if v is not None},
                    ("access_token", "ACCESS_TOKEN", "kite_access_token", "token"),
                )
                api_key = _first_present(
                    {k: str(v) for k, v in data.items() if v is not None},
                    ("api_key", "API_KEY", "kite_api_key"),
                )
                return token, api_key
        except json.JSONDecodeError:
            return None, None
    return text.splitlines()[0].strip(), None


def resolve_zerodha_credentials() -> tuple[Optional[str], Optional[str]]:
    """Resolve Zerodha (api_key, access_token) from explicit settings or existing bot path."""
    api_key = settings.zerodha_api_key.strip() or None
    access_token = settings.zerodha_access_token.strip() or None

    app_path = Path(settings.zerodha_app_path) if settings.zerodha_app_path else None
    app_dir = app_path if (app_path and app_path.is_dir()) else None

    env_map: dict[str, str] = {}
    if settings.zerodha_env_file:
        env_map = _read_env_file(Path(settings.zerodha_env_file))
    elif app_path and app_path.is_file() and app_path.name.startswith(".env"):
        env_map = _read_env_file(app_path)
    elif app_dir:
        for candidate_env in (app_dir / ".env", app_dir / "config" / ".env"):
            if candidate_env.is_file():
                env_map = _read_env_file(candidate_env)
                break

    if not api_key:
        api_key = _first_present(
            env_map, ("ZERODHA_API_KEY", "KITE_API_KEY", "API_KEY")
        )
    if not access_token:
        access_token = _first_present(
            env_map, ("ZERODHA_ACCESS_TOKEN", "KITE_ACCESS_TOKEN", "ACCESS_TOKEN")
        )

    token_candidates: list[Path] = []
    if settings.zerodha_token_file:
        token_candidates.append(Path(settings.zerodha_token_file))
    if app_path and app_path.is_file() and not app_path.name.startswith(".env"):
        token_candidates.append(app_path)
    if app_dir:
        for base in (app_dir, app_dir / "config"):
            for name in (
                "access_token.txt",
                "token.txt",
                "access_token.json",
                "kite_token.json",
                "token.json",
                "config.json",
            ):
                token_candidates.append(base / name)

    for candidate in token_candidates:
        if access_token and api_key:
            break
        file_token, file_key = _read_token_from_file(candidate)
        if not access_token and file_token:
            access_token = file_token
        if not api_key and file_key:
            api_key = file_key

    return api_key, access_token


@lru_cache(maxsize=1)  # looked up (and warned about) once per start
def resolve_delta_state_dir() -> Optional[Path]:
    """The Delta bot's data/state folder; DELTA_APP_PATH may be the bot's folder or its config/ folder."""
    if settings.delta_app_path:
        app_path = Path(settings.delta_app_path)
        for base in (app_path, app_path.parent):
            if (base / "data" / "state").is_dir():
                return base / "data" / "state"
    logging.getLogger("dashboard.config").warning(
        "Delta bot data/state folder not found from DELTA_APP_PATH, so its trailing stops are not shown"
    )
    return None


def resolve_delta_credentials() -> tuple[Optional[str], Optional[str]]:
    """Resolve Delta Exchange (api_key, api_secret) from explicit settings or existing bot path."""
    api_key = settings.delta_api_key.strip() or None
    api_secret = settings.delta_api_secret.strip() or None

    app_path = Path(settings.delta_app_path) if settings.delta_app_path else None
    app_dir = app_path if (app_path and app_path.is_dir()) else None

    env_map: dict[str, str] = {}
    if settings.delta_env_file:
        env_map = _read_env_file(Path(settings.delta_env_file))
    elif app_path and app_path.is_file() and (app_path.name.startswith(".env") or app_path.suffix == ".env"):
        env_map = _read_env_file(app_path)
    elif app_dir:
        for candidate_env in (app_dir / ".env", app_dir / "config" / ".env"):
            if candidate_env.is_file():
                env_map = _read_env_file(candidate_env)
                break

    if not api_key:
        api_key = _first_present(env_map, ("DELTA_API_KEY", "API_KEY"))
    if not api_secret:
        api_secret = _first_present(env_map, ("DELTA_API_SECRET", "API_SECRET"))

    if (not api_key or not api_secret) and app_dir:
        for cfg_file in (app_dir / "config.json", app_dir / "config" / "config.json"):
            if cfg_file.is_file():
                try:
                    data = json.loads(cfg_file.read_text(encoding="utf-8"))
                    if isinstance(data, dict):
                        str_data = {k: str(v) for k, v in data.items() if v is not None}
                        api_key = api_key or _first_present(
                            str_data, ("delta_api_key", "DELTA_API_KEY", "api_key")
                        )
                        api_secret = api_secret or _first_present(
                            str_data, ("delta_api_secret", "DELTA_API_SECRET", "api_secret")
                        )
                except json.JSONDecodeError:
                    pass

    return api_key, api_secret
