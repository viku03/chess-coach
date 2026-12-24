#!/usr/bin/env python3
"""Pick middlegame and endgame puzzles from Lichess's free puzzle database (CC0) -> data/tactics.json

Rarely needed. Download lichess_db_puzzle.csv.zst (about 300 MB) from https://database.lichess.org/#puzzles, then:
    zstdcat lichess_db_puzzle.csv.zst | .venv/bin/python tools/build_tactics.py

Per theme it keeps well-tested puzzles spread evenly over ratings 1500-2500, his own openings first.
"""
import csv, heapq, json, os, sys, time
import chess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MIDDLEGAME = {  # theme -> Lichess tags that count as it
    "Forks": ["fork"], "Pins": ["pin"], "Skewers": ["skewer", "xRayAttack"], "Discovered attacks": ["discoveredAttack", "discoveredCheck", "doubleCheck"],
    "Deflection": ["deflection"], "Attraction": ["attraction"], "Removing the defender": ["capturingDefender"], "Clearance and interference": ["clearance", "interference"],
    "Hanging pieces": ["hangingPiece"], "Trapped pieces": ["trappedPiece"], "In-between moves": ["intermezzo"], "Quiet moves": ["quietMove"],
    "Defence": ["defensiveMove"], "Sacrifices": ["sacrifice"], "Kingside attack": ["kingsideAttack"], "Exposed king": ["exposedKing"],
    "Mating attacks": ["mateIn2", "mateIn3", "mateIn4"]}
ENDGAME = {"Pawn endings": ["pawnEndgame"], "Rook endings": ["rookEndgame"], "Queen endings": ["queenEndgame"], "Queen and rook endings": ["queenRookEndgame"],
           "Bishop endings": ["bishopEndgame"], "Knight endings": ["knightEndgame"]}
OPENINGS = ("Vienna_", "Sicilian_Defense_Grand_Prix", "Sicilian_Defense_Closed", "French_Defense_Advance", "Caro-Kann_Defense_Fantasy",
            "Scandinavian_", "Queens_Gambit_Declined", "Queens_Pawn_Game_London")
LOW, HIGH, STEP, PER_BUCKET = 1500, 2500, 100, 20


def usable(r):
    return (LOW <= int(r["Rating"]) < HIGH and int(r["Popularity"]) >= 90 and int(r["NbPlays"]) >= 1000
            and int(r["RatingDeviation"]) <= 90 and "oneMove" not in r["Themes"].split())


def select(rows):
    """{(phase, theme, rating bucket): best rows}. Each puzzle may serve several themes."""
    heaps = {}
    for r in rows:
        tags = set(r["Themes"].split())
        phase, themes = ("middlegame", MIDDLEGAME) if "middlegame" in tags else ("endgame", ENDGAME) if "endgame" in tags else (None, {})
        if not phase or not usable(r): continue
        mine = any(o.startswith(OPENINGS) for o in r["OpeningTags"].split())
        score = (mine, int(r["Popularity"]), int(r["NbPlays"]), r["PuzzleId"])
        for name, want in themes.items():
            if tags.isdisjoint(want): continue
            h = heaps.setdefault((phase, name, int(r["Rating"]) // STEP), [])
            (heapq.heappush if len(h) < PER_BUCKET else heapq.heappushpop)(h, (score, r))
    return heaps


def convert(r, phase):
    """Lichess's first move is the opponent's. Raises ValueError if any move is illegal."""
    b = chess.Board(r["FEN"]); ms = r["Moves"].split()
    b.push_uci(ms[0]); fen, sol, san = b.fen(), [], []
    for u in ms[1:]:
        m = b.parse_uci(u); sol.append(m.uci()); san.append(b.san(m)); b.push(m)
    names, tags = MIDDLEGAME if phase == "middlegame" else ENDGAME, set(r["Themes"].split())
    out = dict(id="t" + r["PuzzleId"], fen=fen, side="w" if chess.Board(fen).turn else "b", last_uci=ms[0], solution=sol, solution_san=san,
               rating=int(r["Rating"]), themes=[n for n, w in names.items() if not tags.isdisjoint(w)])
    if r["GameUrl"].startswith("https://lichess.org/"): out["url"] = r["GameUrl"]
    return out


def main():
    heaps = select(csv.DictReader(sys.stdin))
    out = {"middlegame": {}, "endgame": {}}
    for (phase, _, _), h in heaps.items():
        for _, r in h:
            if r["PuzzleId"] not in out[phase]: out[phase][r["PuzzleId"]] = convert(r, phase)
    path = os.path.join(ROOT, "data", "tactics.json")
    with open(path + ".tmp", "w") as f:
        json.dump(dict(built=time.strftime("%Y-%m-%d %H:%M"), source="Lichess puzzle database (CC0)", themes=dict(middlegame=list(MIDDLEGAME), endgame=list(ENDGAME)),
                       **{k: sorted(v.values(), key=lambda p: p["rating"]) for k, v in out.items()}), f)
    os.replace(path + ".tmp", path)
    for k, v in out.items(): print(k, len(v))


if __name__ == "__main__":
    main()
