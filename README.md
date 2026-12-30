# Trading Command Center

A lightweight, Pi-friendly trading dashboard for monitoring **Zerodha** (MCX Commodities, Nifty/Stock Options, Stocks) and **Delta Exchange** (Crypto Futures) in one dark-mode interface.

## Architecture
- **Backend (`backend/`):** Python **FastAPI** server that reads Zerodha (`pykiteconnect`) and Delta Exchange (`httpx` + HMAC-SHA256) REST APIs directly using your existing bots' credentials/token files on the Raspberry Pi. Records 60-second intraday PnL snapshots to SQLite (WAL mode).
- **Frontend (`frontend/`):** **React (Vite + TypeScript) + Tailwind CSS + TradingView Lightweight Charts**.

---

## 1. Local Development (Preview with Mock Data)

**macOS / Linux, one command** (installs dependencies on first run, `Ctrl+C` stops both), then open `http://localhost:5173`:
```bash
./run.sh
```

Or start the two parts by hand:

### Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
By default, `backend/.env` has `MOCK_MODE=true`, so you can preview all panels immediately.

### Frontend (Dev Mode)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## 2. Production Deployment on Raspberry Pi

### Option A: One-Command Setup Script (Recommended)
```bash
git clone https://github.com/gopinath0332-del/Dashboard.git
cd Dashboard
chmod +x deploy/setup_pi.sh
./deploy/setup_pi.sh
```
The script builds the React frontend, creates the Python `.venv`, initializes `backend/.env` (with `MOCK_MODE=false`), and installs/starts the `trading-dashboard` `systemd` service using your current user and directory automatically. Then update `ZERODHA_APP_PATH`, `DELTA_APP_PATH` and `MCX_APP_PATH` in `backend/.env` and run `sudo systemctl restart trading-dashboard`.

### Option B: Manual Setup
1. **Build the React frontend** (FastAPI serves `frontend/dist` automatically):
   ```bash
   cd frontend
   npm install
   npm run build
   ```
2. **Configure `backend/.env`** (copy from `backend/.env.example`):
   ```ini
   MOCK_MODE=false
   ZERODHA_APP_PATH=/home/pi/zerodha-bot
   DELTA_APP_PATH=/home/pi/delta-exchange-alog/config
   MCX_APP_PATH=/home/pi/mcx-comm
   DELTA_BASE_URL=https://api.india.delta.exchange
   ```
3. **Run FastAPI (or install as a 24/7 systemd service):**
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
   To run continuously in the background and auto-start on boot, copy [deploy/trading-dashboard.service](deploy/trading-dashboard.service) (update `User` and paths if needed):
   ```bash
   sudo cp deploy/trading-dashboard.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now trading-dashboard
   ```
4. **Access on your LAN:** Open `http://<pi-ip>:8000` or `http://raspberrypi.local:8000` (or reverse-proxy port `80` with Nginx/Caddy).
5. **Dedicated Monitor (Kiosk Mode):**
   ```bash
   chromium --kiosk http://localhost:8000
   ```
