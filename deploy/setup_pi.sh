#!/usr/bin/env bash
set -euo pipefail

# One-command Raspberry Pi production setup for Trading Command Center
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CURRENT_USER="${USER:-$(whoami)}"
SERVICE_NAME="trading-dashboard"
SERVICE_PATH="/etc/systemd/system/${SERVICE_NAME}.service"

echo "=== Trading Command Center — Raspberry Pi Setup ==="
echo "Repo directory : ${REPO_DIR}"
echo "Service user   : ${CURRENT_USER}"
echo ""

# 1. Check prerequisites
for cmd in python3 npm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: '$cmd' is not installed. Please install it first and re-run this script."
    exit 1
  fi
done

# 2. Build React frontend
echo "[1/4] Building React frontend..."
cd "${REPO_DIR}/frontend"
npm install
npm run build

# 3. Set up Python virtual environment & dependencies
echo "[2/4] Setting up Python backend..."
cd "${REPO_DIR}/backend"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi
./.venv/bin/pip install --upgrade pip
./.venv/bin/pip install -r requirements.txt

# 4. Create backend/.env if missing
echo "[3/4] Checking backend/.env..."
if [ ! -f "${REPO_DIR}/backend/.env" ]; then
  cp "${REPO_DIR}/backend/.env.example" "${REPO_DIR}/backend/.env"
  sed -i 's/^MOCK_MODE=true/MOCK_MODE=false/' "${REPO_DIR}/backend/.env"
  echo "Created backend/.env with MOCK_MODE=false."
  echo "IMPORTANT: Edit backend/.env to set ZERODHA_APP_PATH, DELTA_APP_PATH, MCX_APP_PATH and (optional) DISCORD_WEBHOOK_URL!"
else
  echo "backend/.env already exists — keeping existing settings."
fi

# 5. Install and start systemd service using current user & repo path
echo "[4/4] Installing systemd service (${SERVICE_NAME})..."
TMP_SERVICE="$(mktemp)"
cat > "${TMP_SERVICE}" <<EOF
[Unit]
Description=Trading Command Center (FastAPI + React)
After=network-online.target
Wants=network-online.target

[Service]
User=${CURRENT_USER}
WorkingDirectory=${REPO_DIR}/backend
ExecStart=${REPO_DIR}/backend/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo cp "${TMP_SERVICE}" "${SERVICE_PATH}"
rm -f "${TMP_SERVICE}"
sudo systemctl daemon-reload
sudo systemctl enable --now "${SERVICE_NAME}"

LOCAL_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo '<pi-ip>')"
HOST_NAME="$(hostname 2>/dev/null || echo 'raspberrypi')"

echo ""
echo "=== Setup Complete ==="
echo "Service status : sudo systemctl status ${SERVICE_NAME}"
echo "Live logs      : journalctl -u ${SERVICE_NAME} -f"
echo "Dashboard URL  : http://${LOCAL_IP}:8000  (or http://${HOST_NAME}.local:8000)"
echo ""
echo "If you haven't set your bot paths yet:"
echo "  nano ${REPO_DIR}/backend/.env"
echo "  sudo systemctl restart ${SERVICE_NAME}"
