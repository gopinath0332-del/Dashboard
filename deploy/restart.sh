#!/usr/bin/env bash
set -euo pipefail

sudo systemctl restart trading-dashboard
sudo systemctl status trading-dashboard --no-pager
