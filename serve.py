#!/usr/bin/env python3
"""Serve the app on this Mac only:  .venv/bin/python serve.py [port]   then open http://localhost:8765

Same as `python3 -m http.server`, but tells the browser to always check for newer files after an update.
Players built with ./setup.sh <username> are at http://localhost:8765/p/<username>/ (their players/<username>/site/).
"""
import functools, http.server, os, re, sys, urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(ROOT, "app")
PLAYER_PATH = re.compile(r"^/p/([a-z0-9_-]{1,40})(/.*)?$")


def site(name):
    return os.path.join(ROOT, "players", name, "site")


class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        """/p/<name>/... comes from that player's site/ folder; everything else from app/."""
        m = PLAYER_PATH.match(urllib.parse.urlsplit(path).path)
        if m and os.path.isdir(site(m[1])):
            self.directory, path = site(m[1]), m[2] or "/"
        else:
            self.directory = APP
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, *a): pass

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f"Chess Coach: http://localhost:{port}  (Ctrl+C to stop)", flush=True)
    try: http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=APP)).serve_forever()
    except KeyboardInterrupt: pass
