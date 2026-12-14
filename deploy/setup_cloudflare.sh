#!/usr/bin/env bash
set -euo pipefail

# One-command Cloudflare Quick Tunnel setup for Trading Command Center (Raspberry Pi)
SERVICE_NAME="cloudflared"
SERVICE_PATH="/etc/systemd/system/${SERVICE_NAME}.service"
TARGET_URL="${1:-http://127.0.0.1:8000}"
METRICS_ADDR="127.0.0.1:20241"

echo "=== Cloudflare Quick Tunnel Setup ==="
echo "Target URL   : ${TARGET_URL}"
echo "Metrics Addr : ${METRICS_ADDR}"
echo ""

# 1. Install cloudflared if missing
if ! command -v cloudflared >/dev/null 2>&1; then
  echo "[1/3] Installing cloudflared..."
  ARCH="$(dpkg --print-architecture 2>/dev/null || uname -m)"
  case "${ARCH}" in
    arm64|aarch64) DEB_ARCH="arm64" ;;
    armhf|armv7l)  DEB_ARCH="arm" ;;
    amd64|x86_64)  DEB_ARCH="amd64" ;;
    *)
      echo "ERROR: Unsupported architecture '${ARCH}'. Install cloudflared manually."
      exit 1
      ;;
  esac

  TMP_DEB="$(mktemp --suffix=.deb)"
  curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${DEB_ARCH}.deb" -o "${TMP_DEB}"
  sudo dpkg -i "${TMP_DEB}"
  rm -f "${TMP_DEB}"
else
  echo "[1/3] cloudflared is already installed ($(cloudflared --version))."
fi

CLOUDFLARED_BIN="$(command -v cloudflared)"

# 2. Install systemd service
echo "[2/3] Installing systemd service (${SERVICE_NAME})..."
TMP_SERVICE="$(mktemp)"
cat > "${TMP_SERVICE}" <<EOF
[Unit]
Description=Cloudflare Quick Tunnel for Trading Dashboard
After=network-online.target trading-dashboard.service
Wants=network-online.target

[Service]
Type=simple
ExecStart=${CLOUDFLARED_BIN} tunnel --no-autoupdate --metrics ${METRICS_ADDR} --url ${TARGET_URL}
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo cp "${TMP_SERVICE}" "${SERVICE_PATH}"
rm -f "${TMP_SERVICE}"
sudo systemctl daemon-reload
sudo systemctl enable --now "${SERVICE_NAME}"

# Watchdog: systemd cannot see a tunnel that is dead while cloudflared keeps running.
# A root-owned copy is installed, so root never runs a file from the user-writable repo.
echo "Installing tunnel watchdog (checks every 2 minutes)..."
sudo install -m 755 "$(dirname "${BASH_SOURCE[0]}")/tunnel_watchdog.sh" /usr/local/bin/cloudflared-watchdog
sudo tee /etc/systemd/system/cloudflared-watchdog.service >/dev/null <<EOF
[Unit]
Description=Restart the Cloudflare tunnel if it stopped working

[Service]
Type=oneshot
Environment=LOCAL_URL=${TARGET_URL} METRICS_URL=http://${METRICS_ADDR}
ExecStart=/usr/local/bin/cloudflared-watchdog
EOF
sudo tee /etc/systemd/system/cloudflared-watchdog.timer >/dev/null <<EOF
[Unit]
Description=Check the Cloudflare tunnel every 2 minutes

[Timer]
OnBootSec=3min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now cloudflared-watchdog.timer

# 3. Wait briefly for tunnel URL and trigger dashboard Discord notification
echo "[3/3] Waiting for tunnel URL..."
sleep 4
sudo systemctl status "${SERVICE_NAME}" --no-pager || true

if curl -fsS -X POST http://127.0.0.1:8000/api/tunnel/notify >/dev/null 2>&1; then
  echo ""
  echo "Triggered Discord notification via Trading Dashboard."
fi

echo ""
echo "=== Cloudflare Tunnel Setup Complete ==="
echo "Check logs   : journalctl -u ${SERVICE_NAME} -f"
echo "Restart      : sudo systemctl restart ${SERVICE_NAME}"
echo "Watchdog log : journalctl -u cloudflared-watchdog"
