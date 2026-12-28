#!/usr/bin/env python3
"""Work out a new player's profile.json from their own games (run after fetch_games.py; setup.sh does this).

    CHESS_COACH_PLAYER=<username> .venv/bin/python tools/make_profile.py [--force]

Everything comes from the player's games, no opening theory is invented:
  forced    the moves they already play: at each position reached in 10+ of their games, the move they chose
            at least half the time (followed while it stays that clear, up to 6 of their moves). The repertoire
            builder still lets Stockfish overrule any of them that loses more than 0.60 pawns.
  sections  one per common reply to their first move as White, and one per common first move against them as Black,
            named after chess.com's opening name for those games.
  weak      lines where they score 8+ points below what the ratings predict, over 8+ games.
  lines     what the dashboard scores: all games per colour, each section and each weak line.
  eval      the games Stockfish checks: every time control with 200+ rated games, each from the date that covers their last
            400 games of it. The main one (used for the dashboard and weak lines) is rapid if they have 200+, otherwise their
            most played. Bullet is left out: its blunders are mostly the clock.
Edit the file afterwards to change any choice; an existing profile is only replaced with --force.
"""
import argparse, collections, datetime, json, os, sys
import player
from build_puzzles import write_json

MIN_NODE = 10           # games through a position before their choice there counts
MIN_SHARE = 0.5         # ... and how often they must choose the same move
MAX_OURS = 6            # their moves per forced line
WEAK_GAMES, WEAK_POINTS = 8, 8
MAX_WEAK = 6            # per colour
EVAL_GAMES = 400        # per time control
MANY = 200              # rated games that make a time control worth checking
FORMATS = ("rapid", "blitz", "classical", "daily")


def opening_name(games):
    """The most common chess.com opening name for these games, first two words: 'Vienna Game', "Queen's Pawn"."""
    names = collections.Counter()
    for g in games:
        words = [w for w in (g.get("name") or "").split("-") if w and not w[0].isdigit()][:2]
        if words: names[" ".join(words)] += 1
    if not names: return ""
    n = names.most_common(1)[0][0]
    for a, b in (("Queens", "Queen's"), ("Kings", "King's"), ("Caro Kann", "Caro-Kann")):
        if n.startswith(a): n = b + n[len(a):]; break
    return n


def fmt(moves, start=1):
    """['e4', 'e5', 'Nc3'] -> '1.e4 e5 2.Nc3'."""
    out = []
    for i, m in enumerate(moves):
        out.append(f"{start + i // 2}.{m}" if i % 2 == 0 else m)
    return " ".join(out)


def with_prefix(games, moves):
    return [g for g in games if g["san"][:len(moves)] == moves]


def forced_moves(games, side):
    """{line: move} for the moves the player clearly plays, from their games as this colour."""
    out, mine = {}, [g for g in games if g["side"] == side]
    ours = 0 if side == "w" else 1

    def walk(moves):
        gs = with_prefix(mine, moves)
        if len(gs) < MIN_NODE or len(moves) >= 2 * MAX_OURS + ours: return
        nxt = collections.Counter(g["san"][len(moves)] for g in gs if len(g["san"]) > len(moves))
        if not nxt: return
        if len(moves) % 2 == ours:
            mv, n = nxt.most_common(1)[0]
            if n / len(gs) >= MIN_SHARE:
                out[" ".join(moves)] = mv
                walk(moves + [mv])
        else:
            for mv, n in nxt.items():
                if n >= MIN_NODE: walk(moves + [mv])
    walk([])
    return out


def expected(me, opp):
    return 1 / (1 + 10 ** ((opp - me) / 400))


def weak_lines(games, side):
    """The shortest move sequences where the player scores well below expectation, worst first."""
    mine = [g for g in games if g["side"] == side]
    found = []
    for depth in range(2, 9):
        counts = collections.defaultdict(list)
        for g in mine:
            if len(g["san"]) >= depth: counts[tuple(g["san"][:depth])].append(g)
        for moves, gs in counts.items():
            if len(gs) < WEAK_GAMES or any(moves[:len(f)] == f for f, _ in found): continue
            score = sum({"W": 1, "D": .5, "L": 0}[g["res"]] for g in gs) / len(gs)
            vs = 100 * (score - sum(expected(g["me"], g["opp"]) for g in gs) / len(gs))
            if vs <= -WEAK_POINTS: found.append((moves, vs))
    return [list(m) for m, _ in sorted(found, key=lambda x: x[1])[:MAX_WEAK]]


def eval_formats(games):
    """What Stockfish checks: the main time control, with any others they play a lot in "also"."""
    c = collections.Counter(g["tc"] for g in games if g["rated"] and g["tc"] in FORMATS)
    main = "rapid" if c["rapid"] >= MANY or not c else c.most_common(1)[0][0]
    def since(tc):
        ends = sorted(g["end"] for g in games if g["rated"] and g["tc"] == tc)[-EVAL_GAMES:]
        return datetime.date.fromtimestamp(ends[0] if ends else 0).isoformat()
    also = [dict(tc=t, since=since(t)) for t, n in c.most_common() if t != main and n >= MANY]
    return dict(tc=main, since=since(main), **(dict(also=also) if also else {}))


def make(gj):
    games = [g for g in gj["games"] if g["tc"] != "bullet" and g["san"]]
    ev = eval_formats(gj["games"])
    timed = [g for g in gj["games"] if g["rated"] and g["tc"] == ev["tc"]]
    forced = {**forced_moves(games, "w"), **forced_moves(games, "b")}
    families, sections, lines = [["w", "", "w-other", "White: other openings"], ["b", "", "b-other", "Black: other first moves"]], {}, {"w": [], "b": []}

    white = [g for g in games if g["side"] == "w"]
    firsts = collections.Counter(g["san"][0] for g in white)
    first = forced.get("") or (firsts.most_common(1)[0][0] if firsts else "e4")
    for mv, n in firsts.most_common():          # other first moves they play a lot: their own section, for puzzles and the dashboard
        if mv != first and n >= max(MIN_NODE, 0.15 * len(white)):
            name = f"{opening_name(with_prefix(white, [mv])) or 'Other'} ({fmt([mv])})"
            families.append(["w", mv, "w-" + mv, name]); sections["w-" + mv] = name; lines["w"].append([name, [mv]])
    after = with_prefix(white, [first])
    families.append(["w", first, "w-other", f"White: other replies to {fmt([first])}"])
    for mv, n in collections.Counter(g["san"][1] for g in after if len(g["san"]) > 1).most_common():
        if n < max(MIN_NODE, 0.05 * len(after)): break
        moves = [first, mv]; ours = forced.get(" ".join(moves))
        name = f"{opening_name(with_prefix(after, moves)) or 'Other'} ({fmt(moves + ([ours] if ours else []))})"
        sid = f"w-{first}-{mv}"
        families.append(["w", " ".join(moves), sid, name]); sections[sid] = name; lines["w"].append([name, [" ".join(moves)]])
    sections["w-other"] = "White: other openings"

    black = [g for g in games if g["side"] == "b"]
    for mv, n in collections.Counter(g["san"][0] for g in black).most_common():
        if n < max(MIN_NODE, 0.08 * len(black)): break
        ours = forced.get(mv)
        name = f"{opening_name(with_prefix(black, [mv])) or 'Other'} ({fmt([mv] + ([ours] if ours else []))})"
        families.append(["b", mv, "b-" + mv, name]); sections["b-" + mv] = name; lines["b"].append([name, [mv]])
    sections["b-other"] = "Black: other first moves"

    rated = timed if len(timed) >= 100 else [g for g in games if g["rated"]]
    weak = {s: [" ".join(m) for m in weak_lines(rated, s)] for s in "wb"}
    dash = []
    for s, colour in (("w", "White"), ("b", "Black")):
        dash.append([s, f"All games as {colour}", [""]])
        dash += [[s, name, starts] for name, starts in lines[s]]
        dash += [[s, fmt(w.split()), [w]] for w in weak[s] if all([w] != st for _, st in lines[s])]
    return dict(user=gj.get("user"), made="by tools/make_profile.py from the player's games, " + datetime.date.today().isoformat(),
                eval=ev, forced=forced, always=[], notes={}, families=families, sections=sections, weak=weak, lines=dash)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--force", action="store_true", help="replace an existing profile.json"); a = ap.parse_args()
    if not player.name(): sys.exit("Set CHESS_COACH_PLAYER: the original player's profile is written by hand.")
    path = os.path.join(player.data_dir(), "profile.json")
    if os.path.exists(path) and not a.force: print("profile.json already there: keeping it (--force to make it again)"); return
    with open(os.path.join(player.data_dir(), "games.json")) as f: gj = json.load(f)
    p = make(gj)
    write_json(path, p)
    print(f"profile.json: {len(p['forced'])} of their usual moves, {len(p['sections'])} sections, "
          f"{len(p['weak']['w'])} + {len(p['weak']['b'])} weak lines, Stockfish on " + " and ".join(f"{e['tc']} games since {e['since']}" for e in [p["eval"], *p["eval"].get("also", [])]))


if __name__ == "__main__":
    main()
