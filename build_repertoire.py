#!/usr/bin/env python3
"""
Chess Coach – repertoire builder.

Builds a player's opening repertoire from real data (CHESS_COACH_PLAYER picks the player; see tools/player.py):
  * Lichess opening explorer, club level (Lichess players 1600-2200; needs a free token)
  * Lichess masters database
  * Stockfish (checks every one of our moves)

Run on your own Mac:
    export LICHESS_TOKEN=...        # your token stays on your machine
    python3 build_repertoire.py              # full build (resumable)
    python3 build_repertoire.py --quick      # small smoke test (2 minutes)

Output: <player data>/repertoire.json  (+ data/cache/, shared, so it can resume if stopped)
"""
import argparse, json, os, shutil, sys, time, urllib.parse, urllib.request
import chess, chess.engine

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "tools"))
import player
DATA = player.data_dir(); CACHE = player.SHARED_CACHE      # the explorer cache is the same for every player

# ---------------------------------------------------------------- repertoire choices
# The player's choices live in their profile.json (data/profile.json for the original player):
#   forced: moves WE always play when the position arises (SAN, keyed by the moves so far; "notes" says why)
#   always: core identity moves, never overridden by the engine
# Anything not listed is chosen from engine + data.
_prof = player.profile()
FORCED = _prof["forced"]
ALWAYS = set(_prof["always"])
# If a forced move is this much worse than the engine's best (centipawns), use the engine move instead.
FORCED_TOLERANCE = 60
# Among our engine candidates, consider moves within this many centipawns of the best.
PRACTICAL_WINDOW = 30

# ---------------------------------------------------------------- explorer
CLUB = dict(variant="standard", speeds="blitz,rapid,classical", ratings="1600,1800,2000,2200", moves=12, topGames=0, recentGames=0)
MAST = dict(moves=12, topGames=0)
_last = [0.0]

def _get(db, fen, token):
    os.makedirs(CACHE, exist_ok=True)
    key = os.path.join(CACHE, db + "_" + fen.replace("/", "_").replace(" ", "_") + ".json")
    if os.path.exists(key):
        return json.load(open(key))
    params = dict(CLUB if db == "lichess" else MAST); params["fen"] = fen
    url = f"https://explorer.lichess.ovh/{db}?" + urllib.parse.urlencode(params)
    for attempt in range(8):
        wait = 1.1 - (time.time() - _last[0])
        if wait > 0: time.sleep(wait)
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={"User-Agent": "chess-coach-personal", **({"Authorization": "Bearer " + token} if token else {})})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
            json.dump(data, open(key, "w"))
            return data
        except urllib.error.HTTPError as e:
            if e.code == 429:
                print("  rate-limited, waiting 60s", flush=True); time.sleep(60); continue
            if e.code == 401:
                sys.exit("Lichess refused your token. Make a new one (README, step 3), run: rm .lichess_token   then run setup again.")
            print("  HTTP", e.code, "retrying", flush=True); time.sleep(5 * (attempt + 1))
        except Exception as e:
            print("  network error", e, "retrying", flush=True); time.sleep(5 * (attempt + 1))
    raise RuntimeError("explorer unreachable")

# Lichess writes castling as king-takes-rook (e1h1); Stockfish and the app use e1g1.
CASTLING = {"e1h1": "e1g1", "e1a1": "e1c1", "e8h8": "e8g8", "e8a8": "e8c8"}

def stats(d):
    tot = d["white"] + d["draws"] + d["black"]
    mv = []
    for m in d.get("moves", []):
        n = m["white"] + m["draws"] + m["black"]
        mv.append(dict(san=m["san"], uci=CASTLING.get(m["uci"], m["uci"]) if m["san"].startswith("O-O") else m["uci"], n=n, f=(n / tot if tot else 0), w=m["white"], d=m["draws"], b=m["black"]))
    return tot, mv

# ---------------------------------------------------------------- engine
def find_stockfish(path):
    for p in [path, shutil.which("stockfish"), "/opt/homebrew/bin/stockfish", "/usr/local/bin/stockfish"]:
        if p and os.path.exists(p): return p
    sys.exit("Stockfish not found. Install with: brew install stockfish")

def engine_lines(eng, board, multipv, limit):
    info = eng.analyse(board, limit, multipv=multipv)
    out = []
    for i in info:
        if "pv" not in i: continue
        sc = i["score"].pov(board.turn).score(mate_score=10000)
        out.append(dict(uci=i["pv"][0].uci(), san=board.san(i["pv"][0]), cp=sc,
                        pv=board.variation_san(i["pv"][:8])))
    return out

# ---------------------------------------------------------------- build
def key_of(board):
    return " ".join(board.fen().split()[:4])

def load_choices(*paths):
    """Our moves from earlier builds. Engine results vary a little from run to run, and a rebuild must not change moves he has learned."""
    out = {}
    for p in paths:
        if os.path.exists(p):
            with open(p) as f: nodes = json.load(f)["nodes"]
            out.update({k: n for k, n in nodes.items() if n.get("move") and n.get("engine")})
    return out

def keep_choice(node, forced):
    """The earlier node if its move still stands; None if it must be decided (again)."""
    return node if node and (not forced or forced == node["move"]["san"]) else None

def build(args):
    token = os.environ.get("LICHESS_TOKEN", "").strip()
    tf = os.path.join(HERE, ".lichess_token")
    if not token and os.path.exists(tf):
        token = open(tf).read().strip()
    if not token: sys.exit("No Lichess token: put it in .lichess_token or LICHESS_TOKEN (see README).")
    eng = chess.engine.SimpleEngine.popen_uci(find_stockfish(args.stockfish))
    eng.configure({"Threads": args.threads, "Hash": 512})
    limit = chess.engine.Limit(time=args.think)
    nodes = {}      # key -> node
    out_path = os.path.join(DATA, "repertoire.json")
    part_path = out_path + ".partial"      # the finished file is only replaced at the end
    earlier = {} if args.fresh else load_choices(out_path, part_path)
    if earlier: print(f"Keeping {len(earlier)} earlier choices of ours (--fresh to decide again).", flush=True)
    count = [0]

    def ensure(board):
        k = key_of(board)
        if k in nodes: return nodes[k], False
        fen = board.fen()
        club_tot, club = stats(_get("lichess", fen, token))
        mast_tot, mast = stats(_get("masters", fen, token))
        n = dict(fen=fen, club_n=club_tot, mast_n=mast_tot, club=club, mast=mast, children={})
        nodes[k] = n; count[0] += 1
        if count[0] % 25 == 0:
            print(f"  {count[0]} positions", flush=True)
            save(part_path, nodes, args)
        return n, True

    def our_move(board, line, node):
        kept = keep_choice(earlier.get(key_of(board)), FORCED.get(line))
        if kept:
            node["engine"] = kept["engine"]
            return kept["move"], kept["move"]["why"]
        cands = engine_lines(eng, board, 4, limit)
        node["engine"] = cands[:3]
        best = cands[0]
        forced = FORCED.get(line)
        if forced:
            try:
                fm = board.parse_san(forced)
                fc = next((c for c in cands if c["uci"] == fm.uci()), None)
                if fc is None:
                    b2 = board.copy(); b2.push(fm)
                    sub = engine_lines(eng, b2, 1, limit)
                    fc = dict(uci=fm.uci(), san=forced, cp=-sub[0]["cp"] if sub else best["cp"], pv=forced)
                if line in ALWAYS or best["cp"] - fc["cp"] <= FORCED_TOLERANCE:
                    return fc, "repertoire choice"
            except ValueError:
                pass
        # practical choice: within window of best, prefer best club score (min 50 games), then masters popularity
        pool = [c for c in cands if best["cp"] - c["cp"] <= PRACTICAL_WINDOW]
        clubm = {m["uci"]: m for m in node["club"]}; mastm = {m["uci"]: m for m in node["mast"]}
        white = board.turn == chess.WHITE
        def score(c):
            m = clubm.get(c["uci"])
            if m and m["n"] >= 50:
                s = (m["w"] + 0.5 * m["d"]) / m["n"] if white else (m["b"] + 0.5 * m["d"]) / m["n"]
            else:
                s = 0.5
            pop = mastm.get(c["uci"], {}).get("f", 0)
            return s + 0.05 * pop + c["cp"] / 2000
        pick = max(pool, key=score)
        return pick, ("engine best" if pick is best else "practical: scores best at club level within engine margin")

    def walk(board, line, prob, our_color, depth):
        node, new = ensure(board)
        if board.is_game_over(): return
        if board.turn == our_color:
            if "move" not in node:
                mv, why = our_move(board, line, node)
                node["move"] = dict(san=mv["san"], uci=mv["uci"], cp=mv["cp"], pv=mv["pv"], why=why)
            m = chess.Move.from_uci(node["move"]["uci"])
            stop = depth >= args.depth or node["club_n"] + node["mast_n"] < args.min_games
            if stop: return
            board.push(m); walk(board, (line + " " + node["move"]["san"]).strip(), prob, our_color, depth + 1); board.pop()
        else:
            # opponent: union of club moves >= 1% and masters moves >= 5%
            opts = {}
            for m in node["club"]:
                if m["f"] >= args.min_freq: opts[m["uci"]] = dict(san=m["san"], f=m["f"], src="club")
            for m in node["mast"]:
                if m["f"] >= 0.05 and m["uci"] not in opts: opts[m["uci"]] = dict(san=m["san"], f=m["f"], src="masters")
            for uci, o in sorted(opts.items(), key=lambda x: -x[1]["f"]):
                p = prob * max(o["f"], 0.01)
                if p < args.min_prob: continue
                node["children"][uci] = dict(san=o["san"], f=round(o["f"], 4), src=o["src"])
                board.push(chess.Move.from_uci(uci))
                walk(board, (line + " " + o["san"]).strip(), p, our_color, depth)
                board.pop()

    roots = [("white", chess.WHITE, []), ("black", chess.BLACK, [])]
    for name, color, pre in roots:
        print(f"Building {name} repertoire...", flush=True)
        b = chess.Board()
        walk(b, "", 1.0, color, 0)
    eng.quit()
    save(out_path, nodes, args)
    if os.path.exists(part_path): os.remove(part_path)
    print(f"Done: {len(nodes)} positions -> {out_path}")

def save(path, nodes, args):
    os.makedirs(DATA, exist_ok=True)
    tmp = path + ".tmp"
    json.dump(dict(built=time.strftime("%Y-%m-%d %H:%M"), settings=vars(args), nodes=nodes), open(tmp, "w"))
    os.replace(tmp, path)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--depth", type=int, default=15, help="our moves per line")
    ap.add_argument("--min-freq", type=float, default=0.01, help="opponent moves at club level kept if played this often")
    ap.add_argument("--min-prob", type=float, default=0.004, help="drop lines rarer than this")
    ap.add_argument("--min-games", type=int, default=40, help="stop a line when fewer games than this reach it")
    ap.add_argument("--think", type=float, default=1.0, help="Stockfish seconds per our move")
    ap.add_argument("--threads", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    ap.add_argument("--stockfish", default="")
    ap.add_argument("--fresh", action="store_true", help="ignore earlier choices and decide every move again")
    ap.add_argument("--quick", action="store_true")
    a = ap.parse_args()
    if a.quick:
        a.depth, a.min_prob, a.think = 4, 0.05, 0.3
    build(a)
