#!/usr/bin/env python3
"""Stockfish pass over rated games -> data/evals.jsonl (one line per game, resumable).

    .venv/bin/python tools/eval_games.py [--since 2026-06-01] [--tc rapid] [--nodes 100000]   (defaults: profile.json "eval")

Each line: {"end": <game end_time>, "evs": [cp from WHITE's view for the start position and after every ply]}
Mate = +-10000. Game-over positions get +-10000 / 0. Same settings as the original analysis.
"""
import argparse, datetime, json, os, shutil, sys, chess, chess.engine
import player
ROOT = player.ROOT

def pick(games, main, also=(), last=0):
    """Rated games to check: the main time control, then any extra ones (profile.json "eval": {"also": [{"tc", "since"}]})."""
    out = []
    for e in [main, *also]:
        cut = datetime.datetime.fromisoformat(e["since"]).timestamp()
        out += [g for g in games if g["rated"] and g["tc"] == e["tc"] and g["end"] >= cut]
    return sorted(out, key=lambda g: g["end"])[-last:] if last else out


def main():
    ap = argparse.ArgumentParser()
    ev = player.profile()["eval"]
    ap.add_argument("--since", default=ev["since"]); ap.add_argument("--tc", default="", help="only this time control")
    ap.add_argument("--last", type=int, default=0, help="only the most recent N of those games (a quick first build)")
    ap.add_argument("--nodes", type=int, default=100000); ap.add_argument("--threads", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    a = ap.parse_args()
    sf = shutil.which("stockfish") or "/opt/homebrew/bin/stockfish"
    if not os.path.exists(sf): sys.exit("stockfish not found")
    games = json.load(open(os.path.join(player.data_dir(), "games.json")))["games"]
    games = pick(games, dict(tc=a.tc or ev["tc"], since=a.since), () if a.tc else ev.get("also", ()), a.last)
    out = os.path.join(player.data_dir(), "evals.jsonl")
    done = set()
    if os.path.exists(out):
        done = {json.loads(l)["end"] for l in open(out)}
    eng = chess.engine.SimpleEngine.popen_uci(sf); eng.configure({"Threads": a.threads, "Hash": 256})
    with open(out, "a") as f:
        todo = [g for g in games if g["end"] not in done]
        for n, g in enumerate(todo, 1):
            b = chess.Board(); evs = []
            ev = lambda: eng.analyse(b, chess.engine.Limit(nodes=a.nodes))["score"].white().score(mate_score=10000)
            evs.append(ev())
            for u in g["uci"]:
                b.push(chess.Move.from_uci(u))
                if b.is_game_over():
                    w = b.outcome().winner
                    evs.append(10000 if w == chess.WHITE else (-10000 if w == chess.BLACK else 0)); break
                evs.append(ev())
            f.write(json.dumps({"end": g["end"], "evs": evs}) + "\n"); f.flush()
            print(f"{n}/{len(todo)}", flush=True)
    eng.quit()

if __name__ == "__main__":
    main()
