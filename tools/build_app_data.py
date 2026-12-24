#!/usr/bin/env python3
"""Compile the player's data/*.json into the compact files the app loads -> app/data/ (players/<name>/app-data/ for other players)

    .venv/bin/python tools/build_app_data.py
"""
import hashlib, json, os, sys
import chess
from build_puzzles import family
from dashboard import compile_dashboard
import player
ROOT = player.ROOT
DATA, OUT = player.data_dir(), player.app_data_dir()

PUZZLE_FIELDS = ("id fen side move_no played played_uci best_cp played_cp second second_cp pv refutation solution "
                 "solution_san winpct_drop last_uci phase family family_name missed_win result how clock clock_exact "
                 "opening_name game_end me opp url times").split()


def load(name):
    with open(os.path.join(DATA, name)) as f: return json.load(f)


def dump(name, obj):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name)
    with open(path + ".tmp", "w") as f: json.dump(obj, f, separators=(",", ":"))
    os.replace(path + ".tmp", path)
    print(f"{name}: {os.path.getsize(path) // 1024} KB")


def puzzles():
    src = load("puzzles.json")
    out = [{k: p[k] for k in PUZZLE_FIELDS if p.get(k) is not None} for p in src["puzzles"]]
    dump("puzzles.json", dict(built=src["built"], puzzles=out))


# ---------------------------------------------------------------- repertoire
# The player's weak lines (everything after one of these move sequences is flagged) and section names, from profile.json.
# Section ids start with the player's colour.
WEAK = player.profile()["weak"]
SECTIONS = player.profile()["sections"]
VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 100}
key_of = lambda b: " ".join(b.fen().split()[:4])


def describe(board, move):
    """Plain facts about a move, read off the board. No opinions, no theory."""
    piece, name = board.piece_at(move.from_square), chess.piece_name
    out, us = [], board.turn
    last = board.peek() if board.move_stack else None
    if board.is_castling(move):
        out.append("castles " + ("kingside" if chess.square_file(move.to_square) == 6 else "queenside"))
    elif board.is_capture(move):
        victim = board.piece_type_at(move.to_square) or chess.PAWN
        back = last and last.to_square == move.to_square and len(board.move_stack) > 1 and was_capture(board)
        out.append(("recaptures" if back else f"takes the {name(victim)}") + f" on {chess.square_name(move.to_square)}")
    elif piece.piece_type in (chess.KNIGHT, chess.BISHOP) and chess.square_rank(move.from_square) == (0 if us else 7):
        out.append(f"develops the {name(piece.piece_type)}")
    after = board.copy(); after.push(move)
    if after.is_check(): out.append("gives check")
    for sq in after.attacks(move.to_square):
        t = after.piece_at(sq)
        if not t or t.color == us or t.piece_type == chess.KING: continue
        if VALUE[t.piece_type] > VALUE[piece.piece_type]: out.append(f"attacks the {name(t.piece_type)} on {chess.square_name(sq)}")
        elif not after.is_attacked_by(not us, sq): out.append(f"attacks the undefended {name(t.piece_type)} on {chess.square_name(sq)}")
        elif piece.piece_type == t.piece_type == chess.PAWN: out.append(f"challenges the pawn on {chess.square_name(sq)}")
    return out[:3]


def was_capture(board):
    b = board.copy(); m = b.pop()
    return b.is_capture(m)


def moves_table(moves, white, ours):
    """[san, share %, our score %] for the most played moves, always including ours."""
    rows = []
    for i, m in enumerate(moves):
        if m["n"] and (i < 4 or m["san"] == ours):
            rows.append([m["san"], round(100 * m["f"], 1), round(100 * ((m["w"] if white else m["b"]) + .5 * m["d"]) / m["n"])])
    return rows


def own_games(games):
    """(side, position) -> his record there and the moves he chose."""
    out = {}
    for g in games:
        b = chess.Board()
        for ply, u in enumerate(g["uci"][:40]):
            if (ply % 2 == 0) == (g["side"] == "w"):
                r = out.setdefault((g["side"], key_of(b)), dict(W=0, D=0, L=0, moves={}))
                r[g["res"]] += 1; r["moves"][g["san"][ply]] = r["moves"].get(g["san"][ply], 0) + 1
            b.push_uci(u)
    return out


def compile_side(nodes, side, mine):
    white = side == "w"
    ids, out = {}, []

    def visit(board, san, prob):
        """Returns the index of this position, or None if the build never reached it."""
        k = key_of(board)
        n = nodes.get(k)
        if n is None: return None
        weak = any(san[:len(w)] == w for w in map(str.split, WEAK[side]))
        ours = (board.turn == chess.WHITE) == white
        if k in ids:
            e = out[ids[k]]
            if weak and not e.get("weak"): pass        # reached again by a weak move order: fall through and flag it
            elif prob <= e["p"]: return ids[k]
        else:
            ids[k] = len(out); out.append(dict(fen=board.fen(), p=0))
        e = out[ids[k]]
        if weak: e["weak"] = 1
        if prob > e["p"]: e.update(p=round(prob, 5), path=" ".join(san), last=board.peek().uci() if board.move_stack else None)
        if ours:
            mv = n["move"]; m = chess.Move.from_uci(mv["uci"])
            if "san" not in e:
                facts = describe(board, m)
                e.update(id="r" + hashlib.sha1(f"{side}|{k}|{mv['uci']}".encode()).hexdigest()[:10], san=mv["san"], uci=mv["uci"], cp=mv["cp"],
                         pv=mv["pv"], why=mv["why"], facts=facts, engine=[[c["san"], c["cp"]] for c in n["engine"]],
                         club_n=n["club_n"], mast_n=n["mast_n"], club=moves_table(n["club"], white, mv["san"]), mast=moves_table(n["mast"], white, mv["san"]))
                if (side, k) in mine:
                    r = mine[side, k]
                    e["mine"] = [r["W"], r["D"], r["L"], sorted(([s, c] for s, c in r["moves"].items()), key=lambda x: -x[1])[:3]]
            board.push(m); e["next"] = visit(board, san + [mv["san"]], prob); board.pop()
        else:
            replies = []
            for u, c in n["children"].items():
                u = board.parse_uci(u).uci()        # older builds have castling as e1h1; this gives e1g1
                board.push_uci(u); child = visit(board, san + [c["san"]], prob * c["f"]); board.pop()
                if child is not None: replies.append([u, c["san"], c["f"], child, c["src"]])
            e["replies"] = replies
        return ids[k]

    visit(chess.Board(), [], 1.0)
    for e in out:
        if "san" in e: e["sec"] = family(e["path"].split(), side)[0]
    return out


def repertoire():
    src = load("repertoire.json")
    mine = own_games(load("games.json")["games"])
    out = {s: compile_side(src["nodes"], s, mine) for s in "wb"}
    dump("repertoire.json", dict(built=src["built"], sections=SECTIONS, **out))
    print("  cards:", {s: sum("san" in e for e in out[s]) for s in "wb"})


def endings():
    dump("endings.json", load("endings.json"))


def dashboard():
    with open(os.path.join(DATA, "evals.jsonl")) as f: evals = {e["end"]: e["evs"] for e in map(json.loads, f)}
    dump("dashboard.json", compile_dashboard(load("games.json"), evals))


def tactics():
    """The Lichess puzzle set is the same for every player: data/tactics.json unless the player has their own."""
    own = os.path.join(DATA, "tactics.json")
    with open(own if os.path.exists(own) else player.SHARED_TACTICS) as f: dump("tactics.json", json.load(f))


if __name__ == "__main__":
    only = sys.argv[1:]         # e.g. "puzzles.json" to refresh one file
    for name, step in (("puzzles.json", puzzles), ("repertoire.json", repertoire), ("tactics.json", tactics), ("endings.json", endings), ("dashboard.json", dashboard)):
        if only and name not in only: continue
        if name in ("dashboard.json", "tactics.json") or os.path.exists(os.path.join(DATA, name)): step()
        else: print(f"skipped {name}: not built yet")
