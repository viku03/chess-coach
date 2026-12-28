import os, re, sys, tempfile, unittest
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import build_site

class Site(unittest.TestCase):
    """The web page GitHub publishes: plain files only, and only finished players."""
    def make(self, d, *names):
        os.makedirs(os.path.join(d, "app")); open(os.path.join(d, "app", "index.html"), "w").close()
        for n in names:
            os.makedirs(os.path.join(d, "players", n, "site"))
            os.symlink("../../../app/index.html", os.path.join(d, "players", n, "site", "index.html"))
        os.makedirs(os.path.join(d, "players", "unfinished", "data"))
    def test_links_become_files_and_unfinished_players_are_left_out(self):
        with tempfile.TemporaryDirectory() as d:
            self.make(d, "one"); out = os.path.join(d, "out")
            self.assertEqual(build_site.build(os.path.join(d, "players"), out), ["one"])
            f = os.path.join(out, "p", "one", "index.html")
            self.assertTrue(os.path.isfile(f) and not os.path.islink(f))
            with open(os.path.join(out, "index.html")) as h: self.assertIn("url=p/one/", h.read())
    def test_the_default_player_is_included(self):
        with tempfile.TemporaryDirectory() as d:
            self.make(d, "two"); out = os.path.join(d, "out")
            self.assertEqual(build_site.build(os.path.join(d, "players"), out, ("me", os.path.join(d, "app"))), ["me", "two"])
            self.assertTrue(os.path.isfile(os.path.join(out, "p", "me", "index.html")))
    def test_several_players_are_listed(self):
        page = build_site.front_page(["a", "b"])
        self.assertNotIn("refresh", page); self.assertEqual(re.findall(r'href="(.*?)"', page), ["p/a/", "p/b/"])
    def test_an_email_address_stops_the_build(self):
        with tempfile.TemporaryDirectory() as d:
            self.make(d, "one"); app, out = os.path.join(d, "app"), os.path.join(d, "out")
            os.makedirs(os.path.join(app, "vendor"))
            with open(os.path.join(app, "vendor", "LICENSE"), "w") as f: f.write("author@example.com")
            self.assertEqual(build_site.build(os.path.join(d, "players"), out, ("me", app)), ["me", "one"])      # a library's licence is fine
            with open(os.path.join(app, "index.html"), "w") as f: f.write("<p>someone@example.com</p>")
            with self.assertRaisesRegex(SystemExit, "index.html"): build_site.build(os.path.join(d, "players"), out)
    def test_nothing_built_stops(self):
        with tempfile.TemporaryDirectory() as d, self.assertRaises(SystemExit): build_site.build(os.path.join(d, "players"), os.path.join(d, "out"))
