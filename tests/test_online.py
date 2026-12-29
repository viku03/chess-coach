import os, shutil, subprocess, sys, tempfile, time, unittest
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import online

GOOD = dict(SUPABASE_URL="https://x.supabase.co", SUPABASE_PUBLISHABLE_KEY="sb_publishable_abc", SUPABASE_SECRET_KEY="sb_secret_abc")
def text(*p):
    with open(os.path.join(*p)) as f: return f.read()

class PublicFiles(unittest.TestCase):
    """What goes on Cloudflare can be opened by anyone, so it must never hold a player's data, an email or a secret."""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.out = os.path.join(self.tmp.name, "site"); online.site(self.out, GOOD, ["somebody"])
    def tearDown(self): self.tmp.cleanup()
    def test_only_the_shared_puzzles_go_with_the_app(self):
        self.assertEqual(os.listdir(os.path.join(self.out, "data")), ["tactics.json"])
        self.assertNotIn("sb_secret", text(self.out, "js", "online-config.js"))
    def test_it_starts_at_the_login(self):
        page = text(self.out, "index.html")
        self.assertIn('src="js/online.js"', page); self.assertNotIn('src="js/main.js"', page)
    def test_anything_personal_stops_it(self):
        for where, what in (("data/puzzles.json", "{}"), ("js/a.js", "someone@example.com"), ("js/a.js", "sb_secret_abc"), ("js/a.js", "SomeBody")):
            path = os.path.join(self.out, where)
            with open(path, "w") as f: f.write(what)
            with self.assertRaises(SystemExit, msg=what): online.check(self.out, ["somebody"])
            os.remove(path)
        online.check(self.out, ["somebody"])
    def test_a_secret_key_is_never_used_as_the_public_one(self):
        for key in ("sb_secret_abc", "eyJhbGciOi.x.y", ""):
            with self.assertRaises(SystemExit): online.site(os.path.join(self.tmp.name, "two"), {**GOOD, "SUPABASE_PUBLISHABLE_KEY": key})
    def test_uploads_need_the_secret_key(self):
        with self.assertRaises(SystemExit): online.Supabase({**GOOD, "SUPABASE_SECRET_KEY": ""})


class Monthly(unittest.TestCase):
    """The real scripts in an empty folder, with a stand-in for the update itself and for Python."""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.dir = self.tmp.name
        for f in ("online.sh", "monthly.sh"): shutil.copy(os.path.join(ROOT, f), self.dir)
        for f, does in (("update.sh", 'echo "$1" >> updated; [ "$1" != "${BROKEN:-}" ]'), (".venv/bin/python", 'echo "$2" >> uploaded'), ("bin/osascript", "")):
            path = os.path.join(self.dir, f); os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as h: h.write("#!/bin/bash\n" + does + "\n")
            os.chmod(path, 0o755)
        open(os.path.join(self.dir, ".env.online"), "w").close()
        for n in ("anna", "ben", "cara"): os.makedirs(os.path.join(self.dir, "players", n, "site"))
        self.last = os.path.join(self.dir, ".online", "last-update")
    def tearDown(self): self.tmp.cleanup()
    def run_it(self, *cmd, **env):
        return subprocess.run(["/bin/bash", *cmd], cwd=self.dir, capture_output=True, text=True, env={**os.environ, "PATH": os.path.join(self.dir, "bin") + ":/usr/bin:/bin", **env}).returncode
    def updated(self):
        path = os.path.join(self.dir, "updated")
        return text(path).split() if os.path.exists(path) else []
    def test_one_players_problem_does_not_stop_the_others(self):
        self.assertNotEqual(self.run_it("online.sh", "update", BROKEN="anna"), 0)
        self.assertEqual(self.updated(), ["anna", "ben", "cara"])
        self.assertEqual(text(self.dir, "uploaded").split(), ["trainers"])
        self.assertFalse(os.path.exists(self.last), "a failed update must be tried again")
    def test_it_updates_only_when_a_month_has_passed(self):
        self.assertEqual(self.run_it("monthly.sh", "check"), 0)
        self.assertEqual(len(self.updated()), 3)
        for days, runs in ((0, 3), (29, 3), (31, 6), (0, 6)):      # an update resets the date, so the last one waits again
            if days: os.utime(self.last, (time.time() - days * 86400,) * 2)
            self.assertEqual(self.run_it("monthly.sh", "check"), 0)
            self.assertEqual(len(self.updated()), runs, days)
    def test_a_failed_month_is_tried_again(self):
        self.assertNotEqual(self.run_it("monthly.sh", "check", BROKEN="ben"), 0)
        self.assertEqual(self.run_it("monthly.sh", "check"), 0)
        self.assertEqual(len(self.updated()), 6)
