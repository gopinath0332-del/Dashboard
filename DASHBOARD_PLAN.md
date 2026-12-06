# Trading Command Center — Architecture & Implementation Plan

## 1. Overview & Problem Statement
- **Current Setup (Raspberry Pi Production Server):**
  - **Zerodha (3 Applications):** Trading MCX Commodities (`GOLD`, `CRUDEOIL`), Stocks, Nifty Options, and Stock Options.
  - **Delta Exchange (1 Application):** Trading Crypto Futures.
- **Problem:** Checking PnL and trade status requires opening multiple exchange apps on mobile repeatedly.
- **Goal:** Build a centralized, real-time trading dashboard hosted on the Raspberry Pi that displays live PnL, detailed trade/order/margin metrics, and bot health—viewable from a PC browser now and on a dedicated secondary monitor in the future.

---

## 2. System Architecture (Direct REST & Pi-Friendly)

> **Design Principle:** Zero modifications to the 4 live trading bots—the dashboard reads directly from exchange REST APIs on demand.

### Data Flow: Python REST Aggregator
```
[Browser / Dedicated Monitor]
        │  (HTTP GET on refresh, or optional 5–10s auto-refresh)
        ▼
[Python Backend on Pi (FastAPI)]
   ├──► Zerodha REST API (pykiteconnect: positions, orders, margins, holdings)
   ├──► Delta Exchange REST API (httpx/requests: positions, orders, wallet)
   └──► Local Pi Health Check (optional: systemd/process status of the 4 bots)
```

1. **No Bot Changes Needed:** The 4 existing Python trading apps continue running independently.
2. **Python Dashboard Backend (FastAPI):**
   - Uses `pykiteconnect` for Zerodha REST calls (`positions()`, `orders()`, `margins()`, `holdings()`) and `httpx`/`requests` for Delta Exchange REST APIs.
   - **Shared Credentials (Zero Separate Auth):** Reads the Zerodha `api_key` / `access_token` and Delta API credentials directly from your existing trading apps' config/token files on the Pi—avoiding duplicate logins, keeping secrets off the browser, and avoiding CORS issues.
     - *Config via `.env`:* Specify paths to the existing apps in `.env` (e.g., `ZERODHA_APP_PATH`, `DELTA_APP_PATH` or exact token/config file paths) so nothing is hardcoded.
   - Exposes a single normalized `GET /api/dashboard` endpoint.
   - **No WebSockets or Redis:** Simple HTTP REST calls on page refresh (or optional 5–10 second polling) stay well within API rate limits and avoid any WebSocket connection conflicts with your bots.
   - **Per-App Grouping:** Positions can be grouped by `exchange`/`segment` (e.g., `MCX`, `NFO`, `NSE`), or by Kite's order `tag` if multiple bots trade the same segment.
3. **Dashboard Frontend:**
   - **React (Vite) + Tailwind CSS**, with **TradingView Lightweight Charts** if adding PnL curves later.
   - In production on the Pi, the built React app (`npm run build` → `dist/`) can be served directly as static files by FastAPI so only one server process needs to run.

---

## 3. Dashboard Layout & Key Information

### A. Top Command Bar (At-a-Glance)
- **Net Day PnL:**
  - Zerodha Total (Realized + Unrealized in `INR`)
  - Delta Exchange Total (Realized + Unrealized in `USD/USDT`, plus optional `INR` equivalent)
- **Capital & Margin:** Used vs. Available Margin per exchange.
- **Authentication Status (Exchange Pills):**
  - **Zerodha Auth:** `Authenticated` / `Token Expired` / `Missing Token` (detects `TokenException` or missing token file from the existing bot).
  - **Delta Exchange Auth:** `Authenticated` / `Auth Error` / `Unreachable`.
- **Bot Health Indicators (4 Status Pills):**
  - Optional local process/`systemd` status check on the Pi (`Running` / `Stopped` / `Error`) for each of the 4 Python apps.

### B. Live Positions Table (Grouped by Bot / Exchange / Segment)
- **Core Fields:** Bot/Strategy Name, Exchange, Segment (`MCX`, `NFO`, `EQ`, `CRYPTO`), Symbol, Side (`LONG` / `SHORT`), Qty/Lots, Entry Price, Live LTP, **Unrealized PnL (₹/$ and %)**, Stop-Loss, Target, Time in Trade.
- **Options-Specific Fields (Nifty / Stock Options):** Strike, Expiry, Option Type (`CE`/`PE`), Distance from Spot, Greeks (if tracked).
- **Crypto Futures Fields (Delta Exchange):** Leverage, Mark Price, Liquidation Price, Funding Rate.

### C. Orders, Rejections & Execution Feed
- Pending/open Limit & Stop-Loss orders.
- Recent fills with slippage/execution timestamps.
- **Rejected / Failed Orders Panel:** Highlighted prominently in red to catch margin shortfalls or freeze-quantity errors immediately.

### D. Charts & Analytics (Core Visual Panels)
- **Intraday MTM PnL Curve:** Live PnL progression (Realized + Unrealized) plotted separately for Zerodha (`INR`, 9:00 AM–11:55 PM IST) and Delta (`USD`, rolling 24h or daily reset at 00:00 UTC).
  - *How it works:* A lightweight background task in FastAPI records a `(timestamp, trade_date, zerodha_pnl, delta_pnl)` snapshot every **60 seconds** into SQLite (WAL mode).
  - *Reset & Retention:* The chart queries only `trade_date = today` so it resets cleanly each day, while SQLite retains 30–90 days of history (~3–9 MB) before auto-cleaning older rows.
- **Segment / Bot Breakdown:** Horizontal bar or donut chart comparing PnL across **MCX (Gold/Crude)**, **Nifty/Stock Options**, **Stocks**, and **Delta Crypto**.
- **Margin Utilization Bar / Gauge:** Visualizes Used vs. Available Margin (%) for Zerodha and Delta to spot margin pressure early.
- **Optional Add-ons:** Intraday Drawdown from Peak and a 14/30-day Daily Realized PnL bar chart.

### E. Monitor-First UX & Safety
- **Dark Mode & High Contrast:** Large, legible PnL numbers readable from a distance on a dedicated monitor.
- **Audio/Visual Alerts:** Browser chime or border flash on SL hit, order rejection, missed heartbeat, or daily max-loss breach.
- **Read-Only First:** Keep the dashboard strictly read-only initially; any future emergency controls (e.g., *"Pause Bot"* / *"Square Off"*) should require a confirmation modal/PIN.

---

## 4. Deployment & Dedicated Monitor Setup
- **Local Network Access:** Reverse-proxied via **Nginx/Caddy** on the Pi (`http://<pi-ip>` or `http://raspberrypi.local`).
- **Remote Access (Optional):** Use **Tailscale** or **WireGuard** so the dashboard stays private and off the public internet.
- **Dedicated Monitor Mode:** Run Chromium in full-screen kiosk mode (`chromium --kiosk http://localhost:8000`) with a configurable auto-refresh interval (e.g., every 5–10 seconds) plus a manual refresh button.

---

## 5. Phased Implementation Plan
1. **Phase 1 — Weekend MVP:**
   - Build a Python **FastAPI** backend using `pykiteconnect` (Zerodha) and `httpx` (Delta Exchange) to expose `GET /api/dashboard`.
   - Scaffold a **React (Vite) + Tailwind CSS** dark-mode UI showing Net PnL, active positions, and margins on page refresh.
2. **Phase 2 — Rich Trade Info & Alerts:**
   - Add open/rejected orders feed, optional auto-refresh timer (5–10s), local Pi bot process health checks, and audio/visual alerts.
3. **Phase 3 — Dedicated Monitor & Multi-Panel Layout:**
   - Optimize multi-panel grid (e.g., Zerodha on left, Delta on right, orders/alerts at bottom), add intraday PnL snapshots (optional SQLite history), and configure Kiosk mode.
