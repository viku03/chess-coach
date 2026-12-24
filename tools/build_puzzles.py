#!/usr/bin/env python3
"""Turn the player's own blunders into puzzles -> data/puzzles.json

    .venv/bin/python tools/build_puzzles.py [--depth 20] [--threads 2] [--limit N]

1. Candidates: every position in data/evals.jsonl where his move dropped his win% by 20+ points
   (the same rule that made data/puzzle_candidates.json, so new games are picked up after eval_games.py).
2. Stockfish re-checks each one (MultiPV 2) and keeps it only if there is one clear answer.
3. The solution is extended while his next move is still clearly unique (up to 3 of his moves).

Results, including rejections, are cached in data/puzzle_cache.json, so re-runs only analyse new positions.
"""
import argparse, collections, json, math, os, shutil, sys, time
import chess, chess.engine

import player
ROOT = player.ROOT
DATA = player.data_dir()

BLUNDER = 20        # win% lost for a move to count as a blunder
MIN_GAIN = 20       # best move must beat the move he played by this much
MIN_GAP = 10        # ... and beat the second-best move by this much
ALREADY_LOST = 15   # skip positions where even the best move leaves less than this
HOLDS, LOSES = 35, 30   # "only move that doesn't lose": best >= HOLDS while second-best < LOSES
MISSED_WIN_CP = 200
MAX_MOVES = 3       # his moves per puzzle
MAX_NODES = 1_500_000   # about 1 s on an idle Mac; a node cap (not a time cap) keeps results the same when the CPU is busy
CACHE_VERSION = 2


def winpct(cp):
    cp = max(-1500, min(1500, cp))
    return 50 + 50 * (2 / (1 + math.exp(-0.00368208 * cp)) - 1)


# ---------------------------------------------------------------- tags
def phase(move_no):
    return "opening" if move_no <= 15 else ("middlegame" if move_no <= 30 else "late")


def family(san, side):
    """(section, label) from the first moves, from the player's profile (data/profile.json)."""
    return player.family(san, side)


# ---------------------------------------------------------------- candidates
def find_candidates(games, evals):
    out = []
    for g in games:
        evs = evals.get(g["end"])
        if not evs: continue
        sign = 1 if g["side"] == "w" else -1
        b = chess.Board()
        for ply, u in enumerate(g["uci"]):
            if ply + 1 >= len(evs): break
            if (ply % 2 == 0) == (g["side"] == "w"):
                before, after = sign * evs[ply], sign * evs[ply + 1]
                if winpct(before) - winpct(after) >= BLUNDER:
                    out.append(dict(game=g, ply=ply, fen=b.fen(), played=g["san"][ply], played_uci=u))
            b.push(chess.Move.from_uci(u))
    return out


# ---------------------------------------------------------------- engine
class Analyst:
    def __init__(self, path, threads, depth):
        self.eng = chess.engine.SimpleEngine.popen_uci(path)
        self.eng.configure({"Threads": threads, "Hash": 256})
        self.limit = chess.engine.Limit(depth=depth, nodes=MAX_NODES)

    def top2(self, board):
        infos = self.eng.analyse(board, self.limit, multipv=2)
        return [(i["pv"], i["score"].pov(board.turn).score(mate_score=10000)) for i in infos if i.get("pv")]

    def move_cp(self, board, move):
        i = self.eng.analyse(board, self.limit, root_moves=[move])
        return i["score"].pov(board.turn).score(mate_score=10000)

    def close(self):
        self.eng.quit()


def is_unique(lines):
    if len(lines) < 2: return False     # a single legal move tests nothing
    best, second = winpct(lines[0][1]), winpct(lines[1][1])
    return best - second >= MIN_GAP or (best >= HOLDS and second < LOSES)


def make_puzzle(an, fen, played_uci):
    """Engine part of a puzzle, or {"reject": reason}."""
    board = chess.Board(fen)
    played = chess.Move.from_uci(played_uci)
    lines = an.top2(board)
    if not lines: return dict(reject="no move")
    pv, cp = lines[0]
    if winpct(cp) < ALREADY_LOST: return dict(reject="already lost")
    if pv[0] == played: return dict(reject="his move was best")
    if not is_unique(lines): return dict(reject="more than one good move")
    pcp = next((c for l, c in lines if l[0] == played), None)
    if pcp is None: pcp = an.move_cp(board, played)
    if winpct(cp) - winpct(pcp) < MIN_GAIN: return dict(reject="not a big enough mistake")

    res = dict(best_cp=cp, played_cp=pcp, second=board.san(lines[1][0][0]), second_cp=lines[1][1],
               pv=board.variation_san(pv[:8]))
    b2 = board.copy(); b2.push(played)
    if not b2.is_game_over():
        res["refutation"] = b2.variation_san(an.top2(b2)[0][0][:6])
    sol, san = [], []       # his move, reply, his move, ... (always ends on his move)
    while True:
        san.append(board.san(pv[0])); sol.append(pv[0].uci()); board.push(pv[0])
        if len(sol) // 2 + 1 >= MAX_MOVES or board.is_game_over(): break
        reply = pv[1] if len(pv) > 1 else an.top2(board)[0][0][0]
        after = board.copy(); after.push(reply)
        if after.is_game_over(): break
        nxt = an.top2(after)
        if not is_unique(nxt): break
        san.append(board.san(reply)); sol.append(reply.uci())
        board = after; pv = nxt[0][0]
    res.update(solution=sol, solution_san=san)
    return res


# ---------------------------------------------------------------- output
def clock_left(g, ply):
    """Seconds left on his clock right after the move (the definition used in docs/analysis.md)."""
    n = ply // 2
    return g["clk"][n] if n < len(g["clk"]) else None


def assemble(cand, eng_part, exact_clock):
    g, ply = cand["game"], cand["ply"]
    mv = ply // 2 + 1
    fam, label = family(g["san"], g["side"])
    return dict(id=f"{g['end']}-{ply}", fen=cand["fen"], side=g["side"], move_no=mv,
                played=cand["played"], played_uci=cand["played_uci"], **eng_part,
                winpct_drop=round(winpct(eng_part["best_cp"]) - winpct(eng_part["played_cp"]), 1),
                last_uci=g["uci"][ply - 1] if ply else None,
                phase=phase(mv), family=fam, family_name=label,
                missed_win=eng_part["best_cp"] >= MISSED_WIN_CP,
                result=g["res"], how=g["how"], clock=clock_left(g, ply), clock_exact=exact_clock,
                opening=" ".join(g["san"][:6]), opening_name=g["name"], game_end=g["end"],
                me=g["me"], opp=g["opp"], tc=g["tc"], url=g.get("url"))


def write_json(path, obj):
    with open(path + ".tmp", "w") as f: json.dump(obj, f)
    os.replace(path + ".tmp", path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--depth", type=int, default=20); ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--limit", type=int, default=0, help="only the first N candidates (testing)")
    a = ap.parse_args()
    sf = shutil.which("stockfish") or "/opt/homebrew/bin/stockfish"
    if not os.path.exists(sf): sys.exit("stockfish not found")

    with open(os.path.join(DATA, "games.json")) as f: gj = json.load(f)
    with open(os.path.join(DATA, "evals.jsonl")) as f:
        evals = {e["end"]: e["evs"] for e in map(json.loads, f)}
    exact = "ROUNDED" not in gj.get("notes", "")
    cands = find_candidates(gj["games"], evals)
    if a.limit: cands = cands[:a.limit]

    cpath = os.path.join(DATA, "puzzle_cache.json")
    cache = {}
    if os.path.exists(cpath):
        with open(cpath) as f: cache = json.load(f)
    ckey = lambda c: f"v{CACHE_VERSION}|d{a.depth}|{c['fen']}|{c['played_uci']}"
    todo = [c for c in cands if ckey(c) not in cache]
    print(f"{len(cands)} candidates, {len(todo)} to analyse", flush=True)
    if todo:
        an = Analyst(sf, a.threads, a.depth)
        try:
            for n, c in enumerate(todo, 1):
                cache[ckey(c)] = make_puzzle(an, c["fen"], c["played_uci"])
                if n % 10 == 0 or n == len(todo):
                    write_json(cpath, cache); print(f"  {n}/{len(todo)}", flush=True)
        finally:
            an.close()

    puzzles, why = {}, collections.Counter()
    for c in sorted(cands, key=lambda c: -c["game"]["end"]):
        r = cache[ckey(c)]
        if "reject" in r: why[r["reject"]] += 1; continue
        pos = " ".join(c["fen"].split()[:4])
        if pos in puzzles:      # same position blundered in more than one game: keep the latest, count the rest
            puzzles[pos]["times"] += 1; why["repeat of another puzzle"] += 1; continue
        puzzles[pos] = dict(assemble(c, r, exact), times=1)
    out = list(puzzles.values())
    write_json(os.path.join(DATA, "puzzles.json"),
               dict(built=time.strftime("%Y-%m-%d %H:%M"), depth=a.depth, candidates=len(cands),
                    rejected=dict(why), puzzles=out))
    print(f"Done: {len(out)} puzzles; rejected {dict(why)}")


if __name__ == "__main__":
    main()
