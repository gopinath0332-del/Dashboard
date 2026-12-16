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
  # No forced notify: the dashboard posts the new URL to Discord once the tunnel is connected (≤30s).
  echo "New tunnel URL will be posted to Discord once it is connected."
fi
