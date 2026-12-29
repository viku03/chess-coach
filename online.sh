#!/bin/bash
# The online version: the app on Cloudflare, accounts and progress on Supabase. Setup steps: docs/online.md
#   ./online.sh                          put the newest version of the app online
#   ./online.sh add EMAIL USERNAME       give someone an account with the trainer built here
#   ./online.sh update                   add everyone's new games (slow), then upload their trainers. ./monthly.sh on does it every month
#   ./online.sh people | remove EMAIL    who has an account | delete one, with its data
# Only the app's own files go on Cloudflare. tools/online.py stops if a player's data, an email or a secret is among them.
set -euo pipefail
cd "$(dirname "$0")"
py=.venv/bin/python
export WRANGLER_SEND_METRICS=false
run=.online      # what gets uploaded; never committed
stop() { echo; echo "Stopped: $1"; exit 1; }
[ -x "$py" ] || stop "nothing is set up yet. Run ./setup.sh <chess.com username> first."
[ -f .env.online ] || stop "there's no .env.online yet. See docs/online.md."

case "${1:-}" in
"")
  new_node() { command -v npx >/dev/null && node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 19) ? 0 : 1)' 2>/dev/null; }
  new_node || export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"      # Cloudflare's tool needs Node 22.19 or later
  new_node || stop "Cloudflare's tool needs a newer Node. Run: brew install node"
  mkdir -p "$run"
  $py tools/online.py site "$run/site"
  printf '{"name": "chess-coach", "compatibility_date": "2026-12-01", "workers_dev": true, "preview_urls": false, "assets": {"directory": "./site"}}\n' > "$run/wrangler.json"
  npx --yes wrangler@4 deploy --config "$run/wrangler.json" ;;
update)
  failed=""      # one player's problem doesn't hold up the others
  if [ -f .username ] && [ -f data/profile.json ]; then echo "== You"; ./update.sh || failed="$failed you"; fi
  for d in players/*/site; do if [ -d "$d" ]; then name=$(basename "$(dirname "$d")"); echo "== $name"; ./update.sh "$name" || failed="$failed $name"; fi; done
  $py tools/online.py trainers
  [ -z "$failed" ] || stop "these didn't update, everyone else did:$failed"
  mkdir -p "$run"; touch "$run/last-update" ;;      # ./monthly.sh reads its date
add) [ $# -eq 3 ] || stop "it's ./online.sh add EMAIL USERNAME"; $py tools/online.py add "$2" "$3" ;;
people) $py tools/online.py people ;;
remove) [ $# -eq 2 ] || stop "it's ./online.sh remove EMAIL"; $py tools/online.py remove "$2" ;;
*) sed -n 2,7p "$0"; exit 1 ;;
esac
