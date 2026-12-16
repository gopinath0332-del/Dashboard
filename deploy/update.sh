#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "=== Updating Trading Command Center ==="
cd "${REPO_DIR}"
git pull

echo "[1/3] Rebuilding React frontend..."
cd "${REPO_DIR}/frontend"
npm install
npm run build

echo "[2/3] Updating Python dependencies..."
cd "${REPO_DIR}/backend"
./.venv/bin/pip install -r requirements.txt

if [ -f /usr/local/bin/cloudflared-watchdog ]; then
  # Root runs its own copy (see setup_cloudflare.sh), so refresh it or the old logic keeps running.
  sudo install -m 755 "${REPO_DIR}/deploy/tunnel_watchdog.sh" /usr/local/bin/cloudflared-watchdog
fi

echo "[3/3] Restarting service..."
bash "${REPO_DIR}/deploy/restart.sh"
