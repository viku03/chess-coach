#!/usr/bin/env python3
"""The small made-up trainer behind "Try the demo" -> app/demo.json. Kept tiny on purpose; run it only to change the demo.

    .venv/bin/python tools/build_demo.py

Openings: 3 short lines of the Vienna Gambit, from the repertoire built here, without anything about the player.
Blunders: from games a weakened Stockfish plays against itself, checked the same way as a real player's. Nobody's games are used.
Middlegame and endgame: a few Lichess puzzles (CC0) and 2 basic endings.
"""
import json, os, chess, chess.engine
import build_puzzles as bp, player

OUT = os.path.join(player.ROOT, "app", "demo.json")
START, LINES, MOVES = "e4 e5 Nc3 Nf6", ("exf4", "d5", "d6"), 6      # MOVES: ours per line
NAME = "Vienna Gambit"


def openings(rep):
    old, new = rep["w"], []
    def add(i, ours):
        n = old[i]
        at = len(new); new.append(None)
        e = {k: v for k, v in n.items() if k not in ("mine", "weak", "next", "replies", "sec")}
        if "san" in n:
            e["sec"] = "w-e5"
            if n["path"].startswith(START + " f4 " + LINES[1]): e["weak"] = 1
            e["next"] = add(n["next"], ours + 1) if n.get("next") is not None and ours + 1 < MOVES else None
        else:
            moves = START.split() + ["f4"]; done = n["path"].split()
            r = n.get("replies") or []
            if done == moves: r = [x for x in r if x[1] in LINES]
            elif done == moves[:len(done)]: r = [x for x in r if x[1] == moves[len(done)]]
            else: r = sorted(r, key=lambda x: -x[2])[:1]
            e["replies"] = [[x[0], x[1], x[2], add(x[3], ours), x[4]] for x in r]
        new[at] = e
        return at
    add(0, 0)
    return dict(built=rep["built"], sections={"w-e5": NAME}, w=new, b=[])


def games(eng, n):
    """The demo player is White and always starts the same way."""
    out = []
    for i in range(n):
        b, san, uci = chess.Board(), [], []
        for m in (START + " f4 " + LINES[i % 3]).split():
            mv = b.parse_san(m); san.append(m); uci.append(mv.uci()); b.push(mv)
        while not b.is_game_over(claim_draw=True) and len(uci) < 120:
            mv = eng.play(b, chess.engine.Limit(nodes=2000)).move
            san.append(b.san(mv)); uci.append(mv.uci()); b.push(mv)
        o = b.outcome(claim_draw=True)
        if not o or not b.is_checkmate(): continue
        out.append(dict(end=1767225600 + 86400 * i, side="w", san=san, uci=uci, clk=[], res="W" if o.winner else "L", how="checkmated",
                        name=NAME.replace(" ", "-"), me=1500, opp=1500, tc="rapid"))
    return out


def blunders(sf, want=3):
    weak = chess.engine.SimpleEngine.popen_uci(sf); weak.configure({"Threads": 1, "Skill Level": 2})
    try: gs = games(weak, 36)
    finally: weak.quit()
    an = bp.Analyst(sf, 1, 16)
    try:
        evals = {}
        for g in gs:
            b = chess.Board(); evs = [0]
            for u in g["uci"]:
                b.push(chess.Move.from_uci(u))
                evs.append((-10000 if b.turn else 10000) if b.is_checkmate() else an.eng.analyse(b, chess.engine.Limit(nodes=5000))["score"].white().score(mate_score=10000))
            evals[g["end"]] = evs
        out = {}
        for c in bp.find_candidates(gs, evals):
            g = c["game"]
            if g["end"] in out or evals[g["end"]][c["ply"]] < 100: continue            # one from each game, and only where White was better
            r = bp.make_puzzle(an, c["fen"], c["played_uci"])
            if "reject" in r: continue
            p = {**bp.assemble(c, r, False), "times": 1, "family": "w-e5", "family_name": NAME}
            p.pop("clock"); p.pop("url"); out[g["end"]] = p
        return sorted(out.values(), key=lambda p: (len(p["solution"]) > 3, p["second_cp"] - p["best_cp"]))[:want]      # the clearest ones
    finally: an.close()


def tactics(t):
    def some(phase, themes, n):
        out = []
        for i in range(n):
            th = themes[i % len(themes)]
            p = min((x for x in t[phase] if th in x["themes"] and x not in out and len(x["solution"]) <= 3), key=lambda x: (x["rating"], x["id"]))
            out.append(p)
        return [{**p, "themes": [x for x in p["themes"] if x in themes]} for p in out]
    m, e = ["Forks", "Pins", "Mating attacks"], ["Pawn endings", "Rook endings"]
    return dict(built=t["built"], source=t["source"], themes=dict(middlegame=m, endgame=e), middlegame=some("middlegame", m, 10), endgame=some("endgame", e, 5))


def main():
    load = lambda n: json.load(open(os.path.join(player.app_data_dir(), n + ".json")))
    puzzles = blunders(bp.shutil.which("stockfish") or "/opt/homebrew/bin/stockfish")
    demo = dict(repertoire=openings(load("repertoire")), tactics=tactics(json.load(open(player.SHARED_TACTICS))),
                endings=dict(built="", essentials=load("endings")["essentials"][:2], own=[]), puzzles=dict(built="", puzzles=puzzles))
    with open(OUT, "w") as f: json.dump(demo, f, separators=(",", ":"))
    print(f"app/demo.json: {sum('san' in n for n in demo['repertoire']['w'])} opening moves, {len(puzzles)} blunders, {os.path.getsize(OUT) // 1000} KB")


if __name__ == "__main__":
    main()
