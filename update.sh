#!/bin/bash
# Monthly update: new games -> Stockfish pass -> puzzles, endings, dashboard. Safe to stop and run again.
#   ./update.sh              the player in data/, if there is one
#   ./update.sh <username>   a player built with ./setup.sh (players/<username>/)
set -euo pipefail
cd "$(dirname "$0")"
py=.venv/bin/python
[ -x "$py" ] || { echo "No .venv here. See Setup in README.md."; exit 1; }
if [ -n "${1:-}" ]; then
  export CHESS_COACH_PLAYER=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')
  [ -f "players/$CHESS_COACH_PLAYER/data/profile.json" ] || { echo "No player $CHESS_COACH_PLAYER yet: run ./setup.sh $CHESS_COACH_PLAYER first."; exit 1; }
fi
trap 'echo; echo "The update stopped early. What was already there still works; run ./update.sh ${1:-} again to carry on."' ERR

counts() {
  $py -c '
import json, os, sys
sys.path.insert(0, "tools"); import player
d = player.data_dir()
n = lambda f, k: len(json.load(open(os.path.join(d, f)))[k]) if os.path.exists(os.path.join(d, f)) else 0
print(n("games.json", "games"), n("puzzles.json", "puzzles"), n("endings.json", "own"))'
}
read -r g0 p0 e0 <<< "$(counts)"

echo "1/5 Downloading your games from chess.com";  $py tools/fetch_games.py
echo "2/5 Checking new games with Stockfish";      nice -n 5 $py -u tools/eval_games.py
echo "3/5 Building blunder puzzles";               nice -n 5 $py -u tools/build_puzzles.py
echo "4/5 Picking endings to play out";            nice -n 5 $py tools/build_endings.py
echo "5/5 Updating the app";                       $py tools/build_app_data.py

read -r g1 p1 e1 <<< "$(counts)"
echo
echo "Done: $((g1 - g0)) new games, $((p1 - p0)) new blunder puzzles, $((e1 - e0)) new endings. Reload the app to see them."
