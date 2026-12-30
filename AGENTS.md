# AGENTS.md — Trading Command Center

Guidance for AI coding agents (Claude Code, Codex, Cursor, Copilot, etc.) working in this repo.
Human-facing docs: [README.md](README.md) (setup/deploy) and [DASHBOARD_PLAN.md](DASHBOARD_PLAN.md) (product design).

## What this is

A **read-only** trading dashboard that runs 24/7 on a Raspberry Pi. It aggregates live PnL, positions,
holdings, orders and margins from **Zerodha** (Kite Connect — MCX, NFO options, NSE stocks) and
**Delta Exchange** (crypto futures), plus systemd health of the user's 4 separate trading bots.
The dashboard never places, modifies or cancels orders, and must stay that way unless the user explicitly asks.

```
browser ──GET /api/dashboard (polls)──► FastAPI (backend/app/main.py)
                                         ├─ services/zerodha.py   kiteconnect (sync, run in thread)
                                         ├─ services/delta.py     httpx + HMAC-SHA256 signing
                                         ├─ services/health.py    systemctl + /proc system stats
                                         ├─ services/pnl_history.py  SQLite (WAL) 60s PnL snapshots
                                         ├─ services/tunnel.py    Cloudflare quick-tunnel URL → Discord webhook (watcher loop only)
                                         ├─ services/paper.py     mcx-comm's paper trades, read from its data/crude_orb files
                                         └─ services/mock_data.py fake data when MOCK_MODE=true
In production FastAPI also serves frontend/dist as a SPA (single process, port 8000).
```

## Layout

| Path | Purpose |
|---|---|
| `backend/app/main.py` | FastAPI app, routes (`/api/health`, `/api/dashboard` (5s shared cache), `/api/tunnel`), background loops, SPA serving |
| `backend/app/config.py` | `pydantic-settings` `Settings` (reads `backend/.env`) + credential discovery from the bots' own folders |
| `backend/app/models.py` | Pydantic response models — **the API contract** |
| `backend/app/services/` | One module per data source (see diagram) |
| `frontend/src/types.ts` | TypeScript mirror of `models.py` — keep the two in sync |
| `frontend/src/App.tsx` | Fetch/poll loop, theme, layout |
| `frontend/src/components/` | One component per panel (CommandBar, PositionsTable, HoldingsTable, PnlChart, TreemapHeatmap, …) |
| `frontend/src/utils/format.ts` | Currency/time formatting helpers — use these, don't hand-roll |
| `deploy/` | Pi-only shell scripts + systemd unit (use `sudo systemctl`) |

## Commands

Run from the repo root unless noted. The local backend venv is `backend/venv` (on the Pi it is `backend/.venv`).

```bash
# Backend (mock data, no credentials needed) — http://127.0.0.1:8000
cd backend && ./venv/bin/uvicorn app.main:app --reload --port 8000

# Frontend dev server with /api proxied to :8000 — http://localhost:5173
cd frontend && npm run dev

# Frontend unit tests (Node built-in runner, src/**/*.test.ts) + type-check
cd frontend && npm test
cd frontend && npm run typecheck
cd frontend && npm run build

# Backend import / syntax check
cd backend && ./venv/bin/python -c "import app.main" && ./venv/bin/python -m compileall -q app
```

Tests are minimal (only `utils/format.test.ts`); the only backend tests are `cd backend && ./venv/bin/python -m unittest test_quotes test_delta_orders test_zerodha_pnl test_main test_paper` (MCX contract pick, Delta order mapping, Zerodha PnL split, PnL snapshots and routes, paper trades); there is no linter yet.
Before calling a change done: run `npm test` and `npm run typecheck` for frontend changes, the import check for backend changes, and hit `/api/dashboard` in mock mode
(`curl -s localhost:8000/api/dashboard | head -c 500`) when you touch models or the response shape.

## Conventions

- **API contract changes touch three places**: `backend/app/models.py`, `backend/app/services/mock_data.py`
  (so mock mode still validates), and `frontend/src/types.ts`. Add new fields with defaults so older payloads don't break.
- **Money formatting:** Indian grouping for INR everywhere (`₹1,23,45,678.90`, sign before symbol: `-₹52,302`).
  In the frontend use `formatCurrency()` / `formatCompactCurrency()` from `utils/format.ts` (`en-IN` for INR;
  compact units k / L / Cr). Charts must pass a `priceFormatter` that uses them. Never use `toLocaleString()`
  without a locale or `en-US` for rupees, and never "million"/"billion" for rupees. USD (Delta) uses `$`,
  US grouping and k / M. Add a case to `format.test.ts` when you touch formatting.
- **Time zone:** trading dates/timestamps are IST (`IST = timezone(timedelta(hours=5, minutes=30))` in the backend).
  Zerodha snapshots are only taken 09:00–23:55 IST; Delta is 24/7.
- **Blocking SDK calls** (kiteconnect, subprocess/systemctl) run via `asyncio.to_thread` inside an
  `async def` wrapper; keep request handlers non-blocking.
- **Service functions return status, not exceptions:** fetchers catch errors and return an `ExchangeAuthStatus`
  (`Token Expired`, `Auth Error`, `Unreachable`, …) plus empty lists, so one exchange failing never breaks the page.
- Logging: `logging.getLogger("dashboard.<module>")`; never log API keys, secrets, access tokens or full webhook URLs.
- Frontend: React 19 function components + hooks, Tailwind v4 utility classes, `lucide-react` icons,
  `lightweight-charts` for time series. No state library; data flows down from `App.tsx`.
- Pi-friendly: avoid heavy new dependencies (it runs on a Raspberry Pi alongside 4 trading bots).

- Secrets never get a default in `config.py` or a real value in `.env.example`; they belong only in `backend/.env`.

## Safety rules (important)

- **Stay in mock mode.** Local work uses `MOCK_MODE=true` (the default when `backend/.env` is absent).
  Do not set `MOCK_MODE=false` or point `ZERODHA_APP_PATH` / `DELTA_APP_PATH` at real bot folders unless the user asks.
- **Never call exchange APIs that change state** (place/modify/cancel orders, transfers, leverage changes).
  Only the existing read endpoints are in scope.
- **Secrets:** don't read, print or commit `backend/.env`, the bots' `.env` / `access_token*` / `config.json` files,
  or anything under `backend/data/`. Use `backend/.env.example` to learn the config keys.
- **Discord side effect:** the tunnel watcher loop runs even in mock mode and posts new tunnel URLs
  to the configured Discord webhook. Don't run `deploy/restart.sh` locally.
- `deploy/*.sh` are for the Pi (they use `sudo systemctl`, `git pull`). Don't run them on a dev machine.
- **Git:** agents do not commit, push, rebase or reset. Leave changes in the working tree and summarise them.

## Gotchas

- `backend/.env` is resolved relative to the **current working directory** — always start uvicorn from `backend/`.
  The same applies to `data/pnl_history.db` and `logs/`.
- FastAPI only serves the SPA if `frontend/dist` exists; in dev use the Vite server on :5173.
- Zerodha access tokens expire daily (~06:00 IST); `Token Expired` in the UI is normal outside the bot's login window.
- Delta India and Delta Global have different base URLs (`DELTA_BASE_URL`); signatures include method + path + query + body.

## Shared backtest data (mandatory)

Market data for backtests is shared by all projects in `../backtest-data/`, next to this repo. Read `../backtest-data/README.md` before downloading or looking for price history. Save new downloads there with meaningful folder names and add a README row. Keep results, state and keys in this project, and never point a live bot at that folder.
