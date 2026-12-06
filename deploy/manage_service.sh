#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="trading-dashboard"
ACTION="${1:-}"

case "${ACTION}" in
  start)
    sudo systemctl start "${SERVICE_NAME}"
    sudo systemctl status "${SERVICE_NAME}" --no-pager
    ;;
  stop)
    sudo systemctl stop "${SERVICE_NAME}"
    echo "Stopped ${SERVICE_NAME}."
    ;;
  restart)
    sudo systemctl restart "${SERVICE_NAME}"
    sudo systemctl status "${SERVICE_NAME}" --no-pager
    ;;
  status)
    sudo systemctl status "${SERVICE_NAME}" --no-pager
    ;;
  logs)
    journalctl -u "${SERVICE_NAME}" -f
    ;;
  *)
    echo "Usage: $0 {start|stop|restart|status|logs}"
    exit 1
    ;;
esac
