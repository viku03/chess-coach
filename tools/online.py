#!/usr/bin/env python3
"""The online version: people's accounts and trainers on Supabase, and the app's public files. Used through ./online.sh

    online.py add <email> <chess.com username>   make their account if needed, and upload the trainer built here
    online.py trainers                           upload the newest build for everyone who has a trainer online
    online.py people                             who has an account
    online.py remove <email>                     delete their account, trainer and progress
    online.py site <folder>                      the app itself, for the web host: no player's data, no secrets

Reads SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY from .env.online (never committed). The secret key can
read and change everything, so it is only ever used here, on this computer.
"""
import json, os, re, secrets, shutil, sys, urllib.error, urllib.parse, urllib.request
import build_site, player

ENV = os.environ.get("ONLINE_ENV") or os.path.join(player.ROOT, ".env.online")      # ONLINE_ENV: the test copy
FILES = ("puzzles", "repertoire", "endings", "dashboard")
CSP = ("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data: blob:; connect-src 'self' {url}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")


def settings(path=ENV):
    out = {}
    if os.path.exists(path):
        with open(path) as f:
            for line in f:
                k, eq, v = line.strip().partition("=")
                if eq and not k.startswith("#"): out[k.strip()] = v.strip().strip("\"'")
    return out


def public_settings(s):
    """The two values the app may have. Exits if either is missing or the key is a secret one."""
    url, key = s.get("SUPABASE_URL", "").rstrip("/"), s.get("SUPABASE_PUBLISHABLE_KEY", "")
    if not re.fullmatch(r"https://[a-z0-9.-]+|http://127\.0\.0\.1:\d+", url): sys.exit("SUPABASE_URL is missing or wrong in .env.online.")
    if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", key): sys.exit("SUPABASE_PUBLISHABLE_KEY in .env.online must be the one starting sb_publishable_.")
    return url, key


# ---------------------------------------------------------------- accounts and trainers
class Supabase:
    def __init__(self, s):
        self.url, self.key = public_settings(s)[0], s.get("SUPABASE_SECRET_KEY", "")
        if not self.key.startswith("sb_secret_"): sys.exit("Put the secret key (it starts sb_secret_) in .env.online first. Don't send it to anyone.")

    def call(self, method, path, body=None, prefer=None):
        req = urllib.request.Request(self.url + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                     headers={"apikey": self.key, "Content-Type": "application/json", "User-Agent": "chess-coach-personal", **({"Prefer": prefer} if prefer else {})})
        try:
            with urllib.request.urlopen(req, timeout=60) as r: raw = r.read()
        except urllib.error.HTTPError as e:
            sys.exit(f"Supabase said no ({e.code}): {e.read().decode('utf-8', 'replace')[:300]}")
        except urllib.error.URLError as e:
            sys.exit(f"Couldn't reach Supabase ({e.reason}). If the project is paused, open it on supabase.com to wake it up.")
        return json.loads(raw) if raw else None

    def users(self):
        out, page = [], 1
        while True:
            got = self.call("GET", f"/auth/v1/admin/users?page={page}&per_page=200")["users"]
            out += got; page += 1
            if len(got) < 200: return out

    def user(self, email):
        return next((u for u in self.users() if (u.get("email") or "").lower() == email.lower()), None)

    def trainers(self):
        return self.call("GET", "/rest/v1/trainers?select=user_id,username,updated_at")

    def upload(self, user_id, username, files):
        self.call("POST", "/rest/v1/trainers?on_conflict=user_id", dict(user_id=user_id, username=username, built_on="mac", files=files, updated_at="now()"), "resolution=merge-duplicates,return=minimal")


def built_files(username):
    """What the app loads for this player, from their build on this computer; None if there isn't one."""
    folder = os.path.join(player.ROOT, "players", username, "app-data")
    if not os.path.isdir(folder) and os.path.exists(os.path.join(player.ROOT, ".username")) and player.default_user() == username:
        folder = os.path.join(player.ROOT, "app", "data")
    if not os.path.exists(os.path.join(folder, "repertoire.json")): return None
    out = {}
    for name in FILES:
        path = os.path.join(folder, name + ".json")
        if os.path.exists(path):
            with open(path) as f: out[name] = json.load(f)
    return out


def add(sb, email, username):
    username = username.lower()
    if not player.NAME_OK.match(username): sys.exit("That isn't a chess.com username.")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email): sys.exit("That isn't an email address.")
    files = built_files(username)
    if not files: sys.exit(f"There's no trainer for {username} on this computer yet. Run ./setup.sh {username} first.")
    who, password = sb.user(email), None
    if not who:
        password = "-".join(secrets.token_hex(2) for _ in range(4))
        who = sb.call("POST", "/auth/v1/admin/users", dict(email=email, password=password, email_confirm=True))
    sb.upload(who["id"], username, files)
    print(f"{username}'s trainer is in the account {email}.")
    if password: print(f"\nTheir starting password:  {password}\nIt's shown only this once. Ask them to change it at the bottom of the Today tab.")


def update_all(sb):
    for t in sb.trainers():
        files = built_files(t["username"])
        if files: sb.upload(t["user_id"], t["username"], files)
        print(f"{t['username']}: " + ("uploaded" if files else "not built on this computer, left as it was"))


def people(sb):
    has = {t["user_id"]: t for t in sb.trainers()}
    for u in sb.users():
        t = has.get(u["id"])
        print(f"{u.get('email')}  {t['username'] + ', trainer from ' + t['updated_at'][:10] if t else 'no trainer yet'}")


def remove(sb, email):
    who = sb.user(email)
    if not who: sys.exit("Nobody has an account with that email.")
    if input(f"Delete {email}'s account, trainer and progress? This can't be undone. Type yes: ").strip().lower() != "yes": sys.exit("Nothing was deleted.")
    sb.call("DELETE", f"/auth/v1/admin/users/{who['id']}")
    print("Deleted.")


# ---------------------------------------------------------------- the public files
def site(out, s, names=()):
    """The app without anyone's data. Exits if something personal would go with it."""
    url, key = public_settings(s)
    app = os.path.join(player.ROOT, "app")
    shutil.rmtree(out, ignore_errors=True)
    shutil.copytree(app, out, ignore=lambda folder, files: [f for f in files if f == "data" and folder == app or f.startswith(".")])
    os.makedirs(os.path.join(out, "data"))
    shutil.copy(player.SHARED_TACTICS, os.path.join(out, "data", "tactics.json"))      # Lichess puzzles, the same for everyone
    with open(os.path.join(out, "js", "online-config.js"), "w") as f: f.write(f"export default {json.dumps(dict(url=url, key=key))}\n")
    index = os.path.join(out, "index.html")
    with open(index) as f: page = f.read()
    start = '<script type="module" src="js/main.js"></script>'
    if page.count(start) != 1: sys.exit("app/index.html doesn't start the app the way online.py expects.")
    with open(index, "w") as f: f.write(page.replace(start, '<script src="vendor/supabase/supabase.js"></script>\n<script type="module" src="js/online.js"></script>'))
    with open(os.path.join(out, "_headers"), "w") as f:
        f.write(f"/*\n  Content-Security-Policy: {CSP.format(url=url)}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n")
    check(out, names)


def check(out, names):
    bad = [f + " (an email address)" for f in build_site.with_email(out)]
    for folder, _, files in os.walk(out):
        for f in files:
            path = os.path.join(folder, f); rel = os.path.relpath(path, out)
            with open(path, "rb") as h: raw = h.read().lower()
            if b"sb_secret_" in raw and not rel.startswith("vendor"): bad.append(rel + " (a secret key)")
            if not rel.startswith("vendor") and any(n.encode() in raw for n in names if len(n) >= 4): bad.append(rel + " (a player's name)")
    extra = set(os.listdir(os.path.join(out, "data"))) - {"tactics.json"}
    bad += [f"data/{f} (a player's data)" for f in sorted(extra)]
    if bad: sys.exit("Stopped, these must not go online: " + ", ".join(bad))


def player_names():
    folder = os.path.join(player.ROOT, "players")
    return (os.listdir(folder) if os.path.isdir(folder) else []) + ([player.default_user()] if os.path.exists(os.path.join(player.ROOT, ".username")) else [])


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) == 3 and a[0] == "add": add(Supabase(settings()), a[1], a[2])
    elif a == ["trainers"]: update_all(Supabase(settings()))
    elif a == ["people"]: people(Supabase(settings()))
    elif len(a) == 2 and a[0] == "remove": remove(Supabase(settings()), a[1])
    elif len(a) == 2 and a[0] == "site": site(os.path.abspath(a[1]), settings(), player_names())
    else: sys.exit(__doc__)
