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

echo "[3/3] Restarting service..."
sudo systemctl restart trading-dashboard
sudo systemctl status trading-dashboard --no-pager
