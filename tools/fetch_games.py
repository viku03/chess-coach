#!/usr/bin/env python3
"""Download all of a player's games from chess.com's public API (read-only) into data/games.json.

    .venv/bin/python tools/fetch_games.py [--user <chess.com username>]   (default: the current player)

Same format as the original data/games.json, but clocks are exact seconds.
Polite: one request at a time with a short pause. No login, nothing posted.
"""
import argparse, io, json, os, sys, time, urllib.error, urllib.request
import chess, chess.pgn
from build_puzzles import write_json
import player

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRAWS = {"agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"}

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "chess-coach-personal"})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404: sys.exit("chess.com has no player with that username. Check the spelling and try again.")
            print("  retry", url, e, file=sys.stderr); time.sleep(3 * (attempt + 1))
        except Exception as e:
            print("  retry", url, e, file=sys.stderr); time.sleep(3 * (attempt + 1))
    raise RuntimeError(url)

def parse(x, me):
    if x.get("rules") != "chess": return None
    side = "w" if x["white"]["username"].lower() == me else "b"
    p, o = (x["white"], x["black"]) if side == "w" else (x["black"], x["white"])
    r = p["result"]
    res = "W" if r == "win" else ("D" if r in DRAWS else "L")
    game = chess.pgn.read_game(io.StringIO(x.get("pgn", "")))
    if game is None: return None
    san, uci, clk = [], [], []
    b = game.board()
    for i, node in enumerate(game.mainline()):
        mv = node.move
        san.append(b.san(mv)); uci.append(mv.uci()); b.push(mv)
        mine = (i % 2 == 0) == (side == "w")
        if mine and node.clock() is not None: clk.append(int(node.clock()))
    acc = x.get("accuracies")
    h = game.headers
    return dict(end=x["end_time"], tc=x["time_class"], tcc=x["time_control"], rated=bool(x.get("rated")),
                side=side, res=res, how=(o["result"] if res == "W" else r), me=p["rating"], opp=o["rating"],
                eco=h.get("ECO", ""), name=h.get("ECOUrl", "").replace("https://www.chess.com/openings/", ""),
                acc=(acc["white" if side == "w" else "black"] if acc else None),
                oacc=(acc["black" if side == "w" else "white"] if acc else None),
                san=san, uci=uci, clk=clk, url=x.get("url"))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--user", default=player.name()); a = ap.parse_args()
    me = (a.user or player.default_user()).lower()
    arch = get(f"https://api.chess.com/pub/player/{me}/games/archives")["archives"]
    games = []
    for u in arch:
        for x in get(u).get("games", []):
            g = parse(x, me)
            if g: games.append(g)
        print(u.split("/")[-2] + "-" + u.split("/")[-1], len(games), flush=True)
        time.sleep(0.5)
    out = os.path.join(player.data_dir() if ROOT == player.ROOT else os.path.join(ROOT, "data"), "games.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    games.sort(key=lambda g: g["end"])
    if os.path.exists(out):
        with open(out) as f: missing = {g["end"] for g in json.load(f)["games"]} - {g["end"] for g in games}
        if missing: sys.exit(f"Stopped: {len(missing)} games you already had are missing from this download. Nothing was changed; try again later.")
    who = dict(user=me) if player.name() else {}        # data/ is committed, so it never names the default player
    write_json(out, dict(**who, source="chess.com public API, pulled " + time.strftime("%Y-%m-%d"),
                   notes="side = the player's colour; res from their side; clk = their remaining clock (s) after each of their moves; acc only for reviewed games",
                   games=games))
    print("saved", len(games), "games ->", out)

if __name__ == "__main__":
    main()
