# How it works

The technical side of Chess Coach. To just use it, follow [the README](../README.md).

Lines come from real data (the Lichess club and masters databases), with every one of the player's moves checked by Stockfish.

Each player is built by `setup.sh` into `players/<username>/`, which is never committed.

## What's in it
| Part | Where it comes from |
|---|---|
| Opening trainer (spaced repetition: Learn, Drill, Review due, Weak spots, Repeat known) | The player's own repertoire choices + Lichess explorer + Stockfish (`build_repertoire.py`) |
| Blunder puzzles | Positions from their games where Stockfish finds one clear better move (`tools/build_puzzles.py`) |
| Middlegame and endgame puzzles | Lichess puzzle database, CC0 (`tools/build_tactics.py`, shared by every player) |
| Endgames to play out | 7 essentials checked against the Lichess tablebase + endings from their games (`tools/build_endings.py`) |
| Dashboard | Ratings, results by opening against expectation, blunders over time (`tools/dashboard.py`) |
| Square drill | A name like e3 is shown and you click it, from both sides of the board (`app/js/squares.js`) |
| Today | One daily session mixing all of the above |

## Setup by hand
`setup.sh` does all of this for you.
```bash
brew install stockfish
python3 -m venv .venv && .venv/bin/pip install chess
echo "your_lichess_token" > .lichess_token     # never paste the token into a chat
```
Lichess token: lichess.org/account/oauth/token/create, with no scopes ticked. It's only used for the opening explorer.

## Build a player
```bash
./setup.sh <chess.com username>            # full build: a few hours, safe to stop and run again
./setup.sh <chess.com username> --quick    # small build to try it out: about 15 minutes
```
Then `./start.sh <username>`, or serve the app (below) and open `/p/<username>/`.

What it does, all from their public chess.com games (read-only, nothing is posted):
1. Downloads their games.
2. Works out their profile (`players/<username>/data/profile.json`):
   - **their openings:** the moves they already play in 10+ games at least half the time. Stockfish still overrules any that lose more than 0.60 pawns.
   - **sections:** one per common reply to their first move as White and one per common first move against them as Black, named after chess.com's opening names.
   - **weak lines:** where they score 8+ points below what the ratings predict, over 8+ games. These come first in "Weak spots first".
   - **time control:** Stockfish checks every one they've played 200+ rated games of (not bullet), from their last 400 games of each. The stats page uses rapid if it's one of them, otherwise their most played.
3. Has Stockfish check those games, then builds their blunder puzzles and endings.
4. Builds their opening repertoire from the Lichess explorer and Stockfish (`--min-prob 0.004`). Explorer downloads are shared in `data/cache/`, so common openings are quick.
5. Packs it into `players/<username>/app-data/`. The app's code is shared, so fixes to the app reach every player.

To change their openings, edit `forced` in their `profile.json` (and `always` for moves Stockfish may never overrule), then run `CHESS_COACH_PLAYER=<username> .venv/bin/python -u build_repertoire.py --min-prob 0.004 && CHESS_COACH_PLAYER=<username> .venv/bin/python tools/build_app_data.py`. `make_profile.py` never overwrites a profile unless given `--force`.

Each player's progress is saved in the browser separately (one copy per player and per device), and moves between devices through Export/Import. `players/` is not committed to git, so other people's games stay on this Mac.

## Monthly update
```bash
./update.sh <username>
```
Downloads new games, has Stockfish check them, then refreshes the blunder puzzles, endings and dashboard. It only analyses what's new, and you can stop it and run it again at any time. Training progress isn't touched, because that lives in the browser. The opening repertoire isn't rebuilt.

## Build on GitHub instead
`.github/workflows/trainer.yml` builds a player on GitHub's Linux machines and publishes them with GitHub Pages, for people without a computer (steps in the README). It needs a `LICHESS_TOKEN` secret and Pages set to GitHub Actions.
- The steps are in `tools/github.sh`: check the settings, install, run `setup.sh`, then `tools/build_site.py` copies the app and the player's data into plain files.
- Finished work (`players/` and `data/cache/`) is kept as a single commit on the `trainer-data` branch, so a build that runs out of time carries on when it's run again. A build stops after 5 hours 20 minutes, because GitHub ends jobs at 6.
- On the 1st of each month it runs `update.sh` for every player already built in that copy.
- Ubuntu's Stockfish is an older version than Homebrew's, so evals differ slightly from a build on a Mac.

## Run the tests
```bash
.venv/bin/python test.py      # needs Node for the app tests
```

## The online version

Logins and synced progress, with Supabase and Cloudflare: see [online.md](online.md).

## Run the app
```bash
.venv/bin/python serve.py      # then open http://localhost:8765 and type the username, or go straight to /p/<username>/
```

To use it on your phone on the same Wi-Fi, serve it with nginx instead (port 8766, only the app and the players' builds). The script prints the phone link:
```bash
./serve-nginx.sh               # start
./serve-nginx.sh stop          # stop
```
Anyone on the same network can open that link, so stop it on shared Wi-Fi.

To use it from anywhere (any Wi-Fi or mobile data), share it through ngrok.
There is no password, so anyone with the link can open the app and every player's copy, and see their games data:
```bash
./serve-ngrok.sh               # link is on the "Forwarding" line; Ctrl+C stops sharing
```
The free link changes each time unless your ngrok account has a free static domain. If a phone on your Wi-Fi can't open it, use mobile data or set the phone's DNS to 1.1.1.1.
