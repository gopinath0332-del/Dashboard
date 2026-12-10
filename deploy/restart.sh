#!/usr/bin/env bash
set -euo pipefail

sudo systemctl restart trading-dashboard
sudo systemctl status trading-dashboard --no-pager

if systemctl list-unit-files cloudflared.service 2>/dev/null | grep -q cloudflared.service; then
  echo ""
  echo "Restarting cloudflared tunnel..."
  sudo systemctl restart cloudflared
  sleep 4
  sudo systemctl status cloudflared --no-pager || true
  echo ""
  curl -fsS -X POST http://127.0.0.1:8000/api/tunnel/notify || true
  echo ""
fi
