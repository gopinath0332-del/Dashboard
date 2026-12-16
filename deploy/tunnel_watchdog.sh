#!/usr/bin/env bash
# Restarts cloudflared when the quick tunnel is dead although its process is still running.
# Run every 2 minutes by cloudflared-watchdog.timer (installed by setup_cloudflare.sh).
# A restart changes the public URL, so anything that a restart cannot fix is ignored.
set -uo pipefail

LOCAL_URL="${LOCAL_URL:-http://127.0.0.1:8000}"
METRICS_URL="${METRICS_URL:-http://127.0.0.1:20241}"
STATE_DIR="${STATE_DIR:-/run/cloudflared-watchdog}"
MAX_FAILS=3
# Public names resolve through Cloudflare DNS-over-HTTPS: the Pi's own resolver can cache
# "not found" for a brand-new trycloudflare hostname, which would look like a dead tunnel.
DOH="${DOH:-https://1.1.1.1/dns-query}"

mkdir -p "$STATE_DIR"
fails_file="$STATE_DIR/fails"

fetch() { curl -fsS --max-time 15 "$@"; }
healthy() { rm -f "$fails_file"; exit 0; }

# Stopped on purpose: leave it. Crashes are already covered by Restart=always.
systemctl is-active --quiet cloudflared || healthy
# Dashboard down or internet down: a new tunnel would not help.
fetch -o /dev/null "$LOCAL_URL/api/health" || healthy
fetch -o /dev/null https://www.cloudflare.com/cdn-cgi/trace || healthy

host="$( { fetch "$METRICS_URL/quicktunnel"; fetch "$METRICS_URL/metrics"; } 2>/dev/null |
  grep -oE '[a-zA-Z0-9-]+\.trycloudflare\.com' | tail -1)"

if ! fetch -o /dev/null "$METRICS_URL/ready"; then
  reason="no connection to Cloudflare"
elif [ -z "$host" ]; then
  reason="no quick-tunnel hostname in metrics"
elif fetch --doh-url "$DOH" -o /dev/null "https://$host/api/health" ||
     fetch -o /dev/null "https://$host/api/health"; then
  healthy
else
  # Also covers a URL that never worked: 3 checks (~6 min) is ample time for a new hostname to go live.
  reason="https://$host is not answering"
fi

fails=$(( $(cat "$fails_file" 2>/dev/null || echo 0) + 1 ))
echo "Tunnel check failed ($fails/$MAX_FAILS): $reason"
if [ "$fails" -lt "$MAX_FAILS" ]; then
  echo "$fails" > "$fails_file"
  exit 0
fi
rm -f "$fails_file"
echo "Restarting cloudflared"
systemctl restart cloudflared
