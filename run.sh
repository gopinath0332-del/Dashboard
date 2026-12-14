#!/usr/bin/env bash
# Run the dashboard locally: open http://localhost:5173, Ctrl+C stops both servers.
set -euo pipefail
cd "$(dirname "$0")"

# First run only: install dependencies.
[ -x backend/venv/bin/uvicorn ] || { python3 -m venv backend/venv && backend/venv/bin/pip install -r backend/requirements.txt; }
[ -x frontend/node_modules/.bin/vite ] || npm --prefix frontend install

# Both run in the background so that stopping this script always reaches the cleanup below.
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
trap exit INT TERM HUP

# The backend must start from backend/ so it finds .env, data/ and logs/.
(cd backend && exec ./venv/bin/uvicorn app.main:app --reload --port 8000) &
npm --prefix frontend run dev &
wait
