"""Numbers for the app's dashboard, from games.json and evals.jsonl. Same definitions as docs/analysis.md."""
import collections, time
from build_puzzles import BLUNDER, clock_left, phase, winpct

MISTAKE = 10
RECENT_DAYS = 90
MIN_GAMES = 5       # a line with fewer games says nothing
import player


def lines_def():
    """[side, name, [first moves...]] from profile.json: the lines the dashboard scores."""
    return player.profile()["lines"]


def main_tc():
    """The time control the player's analysis covers (profile.json "eval")."""
    return player.profile()["eval"]["tc"]


POINTS = {"W": 1, "D": .5, "L": 0}


def expected(me, opp):
    return 1 / (1 + 10 ** ((opp - me) / 400))


def line_results(games):
    out = []
    for side, name, starts in lines_def():
        gs = [g for g in games if g["side"] == side and any(g["san"][:len(s.split())] == s.split() for s in starts)]
        if len(gs) < MIN_GAMES: continue
        score = sum(POINTS[g["res"]] for g in gs) / len(gs)
        exp = sum(expected(g["me"], g["opp"]) for g in gs) / len(gs)
        out.append(dict(side=side, name=name, n=len(gs), score=round(100 * score, 1), vs=round(100 * (score - exp), 1)))
    return out


def ratings(games):
    """The last rating of each day, per time control."""
    out = {}
    for tc in dict.fromkeys((main_tc(), "rapid", "blitz")):
        days = {}
        for g in games:
            if g["tc"] == tc and g["rated"]: days[time.strftime("%Y-%m-%d", time.localtime(g["end"]))] = g["me"]
        out[tc] = [[d, r] for d, r in sorted(days.items())]
    return out


def drops(g, evs):
    """(ply, win% lost) for each of his moves."""
    sign = 1 if g["side"] == "w" else -1
    for ply in range(0 if g["side"] == "w" else 1, min(len(g["uci"]), len(evs) - 1), 2):
        yield ply, winpct(sign * evs[ply]) - winpct(sign * evs[ply + 1])


def blunder_stats(games, evals):
    months = collections.defaultdict(lambda: dict(games=0, blunders=0, mistakes=0))
    first, clocks, moves = collections.Counter(), collections.Counter(), collections.Counter()
    phases, phase_moves = collections.Counter(), collections.Counter()
    lost = none = 0
    for g in games:
        evs = evals.get(g["end"])
        if not evs: continue
        m = months[time.strftime("%Y-%m", time.localtime(g["end"]))]; m["games"] += 1
        firsts = None
        for ply, d in drops(g, evs):
            no, c = ply // 2 + 1, clock_left(g, ply)
            minute = None if c is None else min(9, int(c // 60))
            phase_moves[phase(no)] += 1; moves[minute] += 1
            if d >= BLUNDER:
                m["blunders"] += 1; phases[phase(no)] += 1; clocks[minute] += 1
                firsts = firsts or no
            elif d >= MISTAKE: m["mistakes"] += 1
        if g["res"] == "L":
            lost += 1
            if firsts: first[min(8, (firsts - 1) // 5)] += 1
            else: none += 1
    return dict(months=[dict(month=k, **v) for k, v in sorted(months.items())],
                losses=lost, no_blunder=none, first=[first[i] for i in range(9)],
                clock=[[clocks[i], moves[i]] for i in range(10)],
                phases={p: [phases[p], phase_moves[p]] for p in ("opening", "middlegame", "late")})


def compile_dashboard(gj, evals):
    games = sorted(gj["games"], key=lambda g: g["end"])
    rapid = [g for g in games if g["tc"] == main_tc() and g["rated"]]       # "rapid": the player's main time control
    since = games[-1]["end"] - RECENT_DAYS * 86400
    analysed = [g for g in rapid if g["end"] in evals]
    return dict(built=time.strftime("%Y-%m-%d %H:%M"), user=gj.get("user"), tc=main_tc(), games=len(games), last_game=games[-1]["end"], recent_days=RECENT_DAYS,
                exact_clock="ROUNDED" not in gj.get("notes", ""), rating=ratings(games),
                lines=dict(all=line_results(rapid), recent=line_results([g for g in rapid if g["end"] >= since])),
                analysed=len(analysed), analysed_from=analysed[0]["end"] if analysed else None, **blunder_stats(analysed, evals))
