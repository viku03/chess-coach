#!/usr/bin/env python3
"""Put every built player into one folder of plain files, for a static web host:  .venv/bin/python tools/build_site.py <folder>

Each player is at p/<username>/, as with serve.py, so progress is saved under the same name. The front page goes to
the only player, or lists them. All links are relative, so it works under any address.
"""
import os, re, shutil, sys
import player

PAGE = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">{head}<title>Chess Coach</title>
<style>body{{margin:0;padding:24px;background:#101c22;color:#e8eef0;font:18px/1.6 system-ui,sans-serif}}a{{color:#8fc1d4;display:block;padding:10px 0}}</style></head>
<body><h1>Chess Coach</h1>{links}</body></html>
"""


def front_page(names):
    head = f'<meta http-equiv="refresh" content="0; url=p/{names[0]}/">' if len(names) == 1 else ""
    return PAGE.format(head=head, links="".join(f'<a href="p/{n}/">{n}</a>' for n in names))


EMAIL = re.compile(rb"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}")


def with_email(out):
    """Files about to go online that hold an email address. vendor/ is skipped: its licences name the libraries' own authors."""
    found = []
    for folder, dirs, files in os.walk(out):
        dirs[:] = [d for d in dirs if d != "vendor"]
        for f in files:
            with open(os.path.join(folder, f), "rb") as h:
                if EMAIL.search(h.read()): found.append(os.path.relpath(os.path.join(folder, f), out))
    return sorted(found)


def build(players, out, own=None):
    """own: (username, app folder) for the player who keeps their data in app/data, if there is one."""
    names = sorted(n for n in (os.listdir(players) if os.path.isdir(players) else []) if player.NAME_OK.match(n) and os.path.isdir(os.path.join(players, n, "site")))
    sites = {n: os.path.join(players, n, "site") for n in names}
    if own: sites[own[0]] = own[1]
    names = sorted(sites)
    if not names: sys.exit("No finished build yet.")
    shutil.rmtree(os.path.join(out, "p"), ignore_errors=True)
    for n in names: shutil.copytree(sites[n], os.path.join(out, "p", n))      # follows the links into app/
    with open(os.path.join(out, "index.html"), "w") as f: f.write(front_page(names))
    leaks = with_email(out)
    if leaks: sys.exit("Stopped: there's an email address in " + ", ".join(leaks) + ". Take it out before this goes online.")
    return names


if __name__ == "__main__":
    if len(sys.argv) != 2: sys.exit(__doc__)
    app = os.path.join(player.ROOT, "app")
    mine = os.path.exists(os.path.join(player.ROOT, ".username")) and os.path.exists(os.path.join(app, "data", "puzzles.json"))
    print("Ready:", ", ".join(build(os.path.join(player.ROOT, "players"), os.path.abspath(sys.argv[1]), (player.default_user(), app) if mine else None)))
