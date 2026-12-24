#!/bin/bash
# Build Chess Coach for any chess.com player, from their public games:
#   ./setup.sh <chess.com username>            full build (a few hours, mostly Stockfish and the Lichess explorer)
#   ./setup.sh <chess.com username> --quick    small build to try it out (about 15 minutes)
# Everything goes in players/<username>/. Safe to stop and run again: it carries on where it stopped.
# Installs what it needs the first time (Stockfish and Python through Homebrew). Then open the app with ./start.sh
set -euo pipefail
cd "$(dirname "$0")"
py=.venv/bin/python
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"      # Homebrew, even if the terminal does not know it yet

user=$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]')
quick=""; [ "${2:-}" = "--quick" ] && quick=1
if [[ ! "$user" =~ ^[a-z0-9_-]{1,40}$ ]]; then
  echo "Usage: ./setup.sh <chess.com username> [--quick]"; exit 1
fi
need() {      # need <command> <Homebrew package>
  command -v "$1" >/dev/null && return
  command -v brew >/dev/null || { echo "Homebrew isn't installed yet. Do step 2 in README.md first, then run this again."; exit 1; }
  echo "Installing $2 (first time only)"; brew install "$2"
}
need stockfish stockfish
find_python() {      # the first Python new enough to use (3.10 or later)
  for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 python3; do
    if command -v "$p" >/dev/null && "$p" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then echo "$p"; return; fi
  done
}
if [ ! -x "$py" ] || ! "$py" -c 'import chess' 2>/dev/null; then
  if [ -z "$(find_python)" ]; then
    command -v brew >/dev/null || { echo "Homebrew isn't installed yet. Do step 2 in README.md first, then run this again."; exit 1; }
    echo "Installing Python (first time only)"; brew install python
  fi
  echo "Setting up Python for this folder (first time only)"
  "$(find_python)" -m venv .venv
  "$py" -m pip install --quiet --disable-pip-version-check chess
fi
if [ ! -s .lichess_token ] && [ -z "${LICHESS_TOKEN:-}" ]; then
  [ -t 0 ] || { echo "No Lichess token: put a free one in .lichess_token (see README.md)."; exit 1; }
  echo "Paste your Lichess token (step 3 in README.md) and press Enter. It stays hidden while you paste."
  read -rs token; token=$(printf '%s' "$token" | tr -d '[:space:]')
  [ -n "$token" ] || { echo "Nothing was pasted. Run this again when you have the token."; exit 1; }
  (umask 077; printf '%s\n' "$token" > .lichess_token)
  echo "Saved on this computer only."
fi
[ -s data/tactics.json ] || echo "Note: no data/tactics.json, so the middlegame and endgame puzzles will be empty (see README.md)."

export CHESS_COACH_PLAYER="$user"
dir="players/$user"
mkdir -p "$dir/data"
if command -v caffeinate >/dev/null; then caffeinate -i -w $$ & fi      # keep the Mac awake until this finishes
trap 'echo; echo "Setup stopped early. Run ./setup.sh $user${quick:+ --quick} again to carry on."' ERR

echo "1/7 Downloading $user's games from chess.com"
$py tools/fetch_games.py
echo "2/7 Working out their openings and weak lines from their games"
$py tools/make_profile.py
echo "3/7 Checking their games with Stockfish"
nice -n 5 $py -u tools/eval_games.py ${quick:+--last 30}
echo "4/7 Building blunder puzzles from their games"
nice -n 5 $py -u tools/build_puzzles.py
echo "5/7 Picking endings to play out"
nice -n 5 $py tools/build_endings.py
echo "6/7 Building their opening repertoire (Lichess explorer + Stockfish)"
if [ -n "$quick" ]; then nice -n 5 $py -u build_repertoire.py --quick
else nice -n 5 $py -u build_repertoire.py --min-prob 0.004; fi
echo "7/7 Putting the app together"
$py tools/build_app_data.py

# The app's code is shared (links into app/); only the data is theirs.
mkdir -p "$dir/site"
for f in index.html style.css js vendor package.json; do ln -sfn "../../../app/$f" "$dir/site/$f"; done
ln -sfn ../app-data "$dir/site/data"

echo
echo "Done! Open the app with:  ./start.sh $user"
echo "Update their games later with: ./update.sh $user"
