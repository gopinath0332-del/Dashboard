#!/usr/bin/env bash
# Self-check for tunnel_watchdog.sh with fake curl and systemctl (safe on any machine):
#   ./deploy/test_tunnel_watchdog.sh
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/tunnel_watchdog.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

cat > "$tmp/curl" <<'FAKE'
#!/usr/bin/env bash
url="${*: -1}"
for down in $DOWN; do [[ "$url" == *"$down"* ]] && exit 22; done
[[ "$url" == */quicktunnel ]] && echo '{"hostname":"abc-def.trycloudflare.com"}'
exit 0
FAKE
cat > "$tmp/systemctl" <<'FAKE'
#!/usr/bin/env bash
[ "$1" = restart ] && echo restart >> "$STATE_DIR/restarts"
exit 0
FAKE
chmod +x "$tmp/curl" "$tmp/systemctl"

export PATH="$tmp:$PATH" STATE_DIR="$tmp/state"
run() { DOWN="$1" bash "$script" >/dev/null; }
restarts() { cat "$STATE_DIR/restarts" 2>/dev/null | wc -l | tr -d ' '; }
expect() { [ "$(restarts)" = "$1" ] || { echo "FAIL: $2 (restarts=$(restarts), want $1)"; exit 1; }; }
public="https://abc-def"

run "$public"; run "$public"
expect 0 "two failures are not enough"
run "$public"
expect 1 "a URL that never answered restarts on the third failure"
run "$public"; run "$public"; run ""; run "$public"; run "$public"
expect 1 "a success resets the count"
for _ in 1 2 3 4; do run "cdn-cgi $public"; run "127.0.0.1:8000 $public"; done
expect 1 "internet or dashboard down never restarts"
run /ready; run /ready; run /ready
expect 2 "lost connection to Cloudflare restarts"
run /quicktunnel; run /quicktunnel; run /quicktunnel
expect 3 "no tunnel hostname restarts"
echo "tunnel watchdog: all checks passed"
