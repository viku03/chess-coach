#!/bin/bash
# Open the app in the browser:   ./start.sh <chess.com username>
# Without a username it opens the only player built here, or the page that asks for a username.
set -euo pipefail
cd "$(dirname "$0")"
[ -x .venv/bin/python ] || { echo "Nothing is set up yet. Run ./setup.sh <chess.com username> --quick first."; exit 1; }
user=$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]')
if [ -z "$user" ] && [ ! -f .username ]; then
  built=(players/*/site)
  [ ${#built[@]} -eq 1 ] && [ -d "${built[0]}" ] && user=$(basename "$(dirname "${built[0]}")")
fi
if [ -n "$user" ] && [ ! -d "players/$user/site" ]; then
  echo "No finished build for $user yet. Run ./setup.sh $user --quick first."; exit 1
fi
url="http://localhost:8765/${user:+p/$user/}"
show() { if command -v open >/dev/null; then open "$url"; fi; echo "Chess Coach is open at $url"; }
if curl -s -o /dev/null http://localhost:8765/; then show; exit; fi      # already running
(sleep 1; show; echo "Leave this window open while you train. Press Ctrl+C to stop.") &
exec .venv/bin/python serve.py
