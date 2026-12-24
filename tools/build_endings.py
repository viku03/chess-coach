#!/usr/bin/env python3
"""Endgames to play out against Stockfish -> data/endings.json

    .venv/bin/python tools/build_endings.py

1. From his own games: the first endgame position (his move) that he was winning but didn't win, or that was level but he lost.
   Each is re-checked with a deeper Stockfish search.
2. Essentials: textbook endings. Their results are checked against Lichess's tablebase (perfect play), never assumed.
"""
import hashlib, json, os, shutil, time, urllib.parse, urllib.request
import chess, chess.engine
from build_puzzles import DATA, family, write_json

VALUE = {chess.PAWN: 0, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
WIN, LEVEL = 200, 80        # centipawns
ESSENTIALS = [  # name, FEN, goal, must he deliver mate?
    ("Mate with king and queen", "8/8/8/3k4/8/8/8/Q3K3 w - - 0 1", "win", True),
    ("Mate with king and rook", "8/8/8/4k3/8/8/8/R3K3 w - - 0 1", "win", True),
    ("King in front of the pawn", "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", "win", False),
    ("Stop the pawn with the opposition", "4k3/8/8/3KP3/8/8/8/8 b - - 0 1", "hold", False),
    ("Queen against a pawn on the seventh", "3Q4/8/8/8/8/K7/3pk3/8 w - - 0 1", "win", False),
    ("Lucena: build the bridge", "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", "win", False),
    ("Philidor: hold with the rook", "4k3/7R/8/3KP3/8/8/8/r7 b - - 0 1", "hold", False),
]


def is_endgame(b):
    return all(sum(VALUE[p.piece_type] for p in b.piece_map().values() if p.color == c) <= 13 for c in chess.COLORS)


def kind(b):
    s = {p.piece_type for p in b.piece_map().values()} - {chess.PAWN, chess.KING}
    if not s: return "Pawn ending"
    if len(s) == 1: return chess.piece_name(s.pop()).capitalize() + " ending"
    return "Queen ending" if chess.QUEEN in s else "Rook and minor piece ending" if chess.ROOK in s else "Minor piece ending"


def goal_for(cp, result):
    if cp >= WIN and result != "W": return "win"
    if abs(cp) <= LEVEL and result == "L": return "hold"
    return None


def candidates(games, evals):
    for g in games:
        evs = evals.get(g["end"])
        if not evs: continue
        b, sign = chess.Board(), 1 if g["side"] == "w" else -1
        for ply, u in enumerate(g["uci"]):
            if ply >= len(evs): break
            if (ply % 2 == 0) == (g["side"] == "w") and is_endgame(b):
                if goal_for(sign * evs[ply], g["res"]): yield g, ply, b.copy()
                break
            b.push_uci(u)


def entry(prefix, b, goal, **kw):
    return dict(id="e" + hashlib.sha1((prefix + b.fen()).encode()).hexdigest()[:10], fen=b.fen(), side="w" if b.turn else "b", goal=goal, kind=kind(b), **kw)


def earlier():
    """The last build. Its endings are kept as they are, so a re-run only analyses new games and never drops one he has practised."""
    path = os.path.join(DATA, "endings.json")
    if not os.path.exists(path): return {}, {}
    with open(path) as f: d = json.load(f)
    return {e["game_end"]: e for e in d["own"]}, {(e["name"], e["fen"]): e for e in d["essentials"]}


def main():
    had, had_basics = earlier()
    with open(os.path.join(DATA, "games.json")) as f: games = json.load(f)["games"]
    with open(os.path.join(DATA, "evals.jsonl")) as f: evals = {e["end"]: e["evs"] for e in map(json.loads, f)}
    eng = chess.engine.SimpleEngine.popen_uci(shutil.which("stockfish") or "/opt/homebrew/bin/stockfish")
    eng.configure({"Threads": 2, "Hash": 256})
    own, dropped = [], 0
    for g, ply, b in candidates(games, evals):
        if g["end"] in had: own.append(had[g["end"]]); continue
        cp = eng.analyse(b, chess.engine.Limit(nodes=6_000_000))["score"].pov(b.turn).score(mate_score=10000)
        goal = goal_for(cp, g["res"])
        if not goal: dropped += 1; continue
        own.append(entry("own", b, goal, cp=cp, move_no=ply // 2 + 1, result=g["res"], how=g["how"], game_end=g["end"], me=g["me"], opp=g["opp"],
                         opening_name=g["name"], family=family(g["san"], g["side"])[1], played=g["san"][ply], last_uci=g["uci"][ply - 1]))
    eng.quit()
    basics = []
    for name, fen, goal, mate in ESSENTIALS:
        if (name, fen) in had_basics: basics.append(had_basics[name, fen]); continue
        b = chess.Board(fen); assert b.is_valid(), name
        req = urllib.request.Request("https://tablebase.lichess.ovh/standard?" + urllib.parse.urlencode(dict(fen=fen)), headers={"User-Agent": "chess-coach-personal"})
        with urllib.request.urlopen(req, timeout=30) as r: cat = json.load(r)["category"]
        time.sleep(1.1)
        if cat != {"win": "win", "hold": "draw"}[goal]: print(f"DROPPED {name}: the tablebase says {cat}"); continue
        basics.append(entry("essential", b, goal, name=name, mate=mate))
    own.sort(key=lambda e: -e["game_end"])
    write_json(os.path.join(DATA, "endings.json"), dict(built=time.strftime("%Y-%m-%d %H:%M"), essentials=basics, own=own))
    print(f"{len(basics)} essentials, {len(own)} from their games ({dropped} dropped on the deeper check)")


if __name__ == "__main__":
    main()
