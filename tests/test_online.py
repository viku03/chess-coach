import os, sys, tempfile, unittest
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
