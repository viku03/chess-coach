"""Which player the pipeline is building for, and where that player's files live.

With no CHESS_COACH_PLAYER set, it is data/ and app/data/ (only used if someone keeps their own copy there).
Every other chess.com user gets their own folder, built by ./setup.sh <username>:
    players/<username>/data/       games, evals, puzzles, repertoire, profile.json
    players/<username>/app-data/   what the app loads
    players/<username>/site/       the app's code (links into app/) plus app-data, served at /p/<username>/
The Lichess explorer cache (data/cache/) and the Lichess puzzle set (data/tactics.json) are shared: neither depends on the player.
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME_OK = re.compile(r"^[a-z0-9_-]{1,40}$")      # chess.com usernames: letters, digits, _ and -


def name():
    p = os.environ.get("CHESS_COACH_PLAYER", "").strip().lower()
    if p and not NAME_OK.match(p): raise SystemExit(f"Not a chess.com username: {p!r}")
    return p


def default_user():
    """The default player's chess.com username, from .username (never committed)."""
    path = os.path.join(ROOT, ".username")
    if not os.path.exists(path): raise SystemExit("Put your chess.com username in a file called .username first.")
    with open(path) as f: u = f.read().strip().lower()
    if not NAME_OK.match(u): raise SystemExit("The name in .username isn't a chess.com username.")
    return u


def folder():
    """players/<name>, or None for the default player."""
    return os.path.join(ROOT, "players", name()) if name() else None


def data_dir():
    return os.path.join(folder(), "data") if name() else os.path.join(ROOT, "data")


def app_data_dir():
    return os.path.join(folder(), "app-data") if name() else os.path.join(ROOT, "app", "data")


SHARED_CACHE = os.path.join(ROOT, "data", "cache")
SHARED_TACTICS = os.path.join(ROOT, "data", "tactics.json")

_profile = {}


def profile():
    """data/profile.json: who the player is and the choices made for them (see tools/make_profile.py)."""
    path = os.path.join(data_dir(), "profile.json")
    if path not in _profile:
        if not os.path.exists(path): raise SystemExit(f"No {os.path.relpath(path, ROOT)} yet: run ./setup.sh <username> first.")
        with open(path) as f: _profile[path] = json.load(f)
    return _profile[path]


def family(san, side, prof=None):
    """(section id, short label) for a game or line: the longest matching start in the profile's families."""
    best = None
    for s, start, fid, label in (prof or profile())["families"]:
        mv = start.split()
        if s == side and list(san[:len(mv)]) == mv and (best is None or len(mv) > best[0]): best = (len(mv), fid, label)
    return (best[1], best[2]) if best else (side + "-other", "Other")
