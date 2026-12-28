import json, os, sys, unittest
import chess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import player
if not os.path.exists(os.path.join(ROOT, "data", "profile.json")):      # no default player here: a small stand-in for the imports
    player.profile = lambda: dict(forced={}, always=[], sections={}, weak=dict(w=[], b=[]), families=[], lines=[], eval=dict(tc="rapid", since="2026-01-01"))
import build_puzzles as bp

def data(*p): return os.path.join(ROOT, *p)

class Rules(unittest.TestCase):
    def test_winpct(self):
        self.assertAlmostEqual(bp.winpct(0), 50); self.assertEqual(bp.winpct(10000), bp.winpct(1500))
    def test_phase_edges(self):
        self.assertEqual([bp.phase(n) for n in (15, 16, 30, 31)], ["opening", "middlegame", "middlegame", "late"])
    def test_unique(self):
        self.assertTrue(bp.is_unique([([], 300), ([], 0)])); self.assertFalse(bp.is_unique([([], 300), ([], 290)]))
        self.assertFalse(bp.is_unique([([], 9999), ([], 9990)])); self.assertFalse(bp.is_unique([([], 300)]))

class GamesToCheck(unittest.TestCase):
    def test_a_second_time_control_is_checked_too(self):
        import eval_games as eg
        g = lambda end, tc, rated=True: dict(end=end, tc=tc, rated=rated)
        games = [g(2e9, "rapid"), g(1e9, "rapid"), g(2e9 + 1, "blitz"), g(1.7e9, "blitz"), g(2e9 + 2, "bullet"), g(2e9 + 3, "rapid", False)]
        rapid, blitz = dict(tc="rapid", since="2020-01-01"), dict(tc="blitz", since="2030-01-01")
        self.assertEqual([x["end"] for x in eg.pick(games, rapid)], [2e9])
        self.assertEqual([x["end"] for x in eg.pick(games, rapid, [blitz])], [2e9, 2e9 + 1])
        self.assertEqual([x["end"] for x in eg.pick(games, rapid, [blitz], last=1)], [2e9 + 1])

class CastlingRegression(unittest.TestCase):
    """Lichess sends castling as e1h1. It has to match Stockfish's e1g1, or club stats for castling are lost and the app can't play it."""
    def test_builder_normalises_castling(self):
        sys.path.insert(0, ROOT)
        import build_repertoire as br
        mv = lambda san, uci: dict(san=san, uci=uci, white=1, draws=0, black=0)
        _, ms = br.stats(dict(white=3, draws=0, black=0, moves=[mv("O-O", "e1h1"), mv("O-O-O", "e8a8"), mv("Rxh1", "e1h1")]))
        self.assertEqual([m["uci"] for m in ms], ["e1g1", "e8c8", "e1h1"])
    def test_app_data_normalises_castling(self):
        import build_app_data as ad
        b = chess.Board("4k3/8/8/8/8/8/8/4K2R w K - 0 1"); k = ad.key_of(b); a = b.copy(); a.push_uci("e1g1")
        base = dict(club=[], mast=[], club_n=0, mast_n=0)
        nodes = {k: dict(base, children={"e1h1": dict(san="O-O", f=1, src="club")}),
                 ad.key_of(a): dict(base, children={}, engine=[], move=dict(san="Kd7", uci="e8d7", cp=0, pv="Kd7", why="engine best"))}
        real, chess.Board = chess.Board, lambda *x: b.copy() if not x else real(*x)
        try: out = ad.compile_side(nodes, "b", {})
        finally: chess.Board = real
        self.assertEqual(out[0]["replies"][0][0], "e1g1")

class RebuildKeepsMoves(unittest.TestCase):
    """A deeper rebuild changed 27 of our moves through engine noise, including 3.Bc4 in his Vienna."""
    def test_earlier_choices_stand_unless_forced_otherwise(self):
        sys.path.insert(0, ROOT)
        import build_repertoire as br
        n = dict(move=dict(san="Bc4"), engine=[{}])
        self.assertIs(br.keep_choice(n, None), n); self.assertIs(br.keep_choice(n, "Bc4"), n)
        self.assertIsNone(br.keep_choice(n, "Nf3")); self.assertIsNone(br.keep_choice(None, None))
    def test_an_interrupted_build_keeps_both_files(self):
        import tempfile
        import build_repertoire as br
        node = lambda san: dict(move=dict(san=san), engine=[{}])
        with tempfile.TemporaryDirectory() as d:
            a, b = os.path.join(d, "a"), os.path.join(d, "b")
            for path, nodes in ((a, dict(x=node("e4"), y=dict(children={}))), (b, dict(z=node("d5")))):
                with open(path, "w") as f: json.dump(dict(nodes=nodes), f)
            self.assertEqual(set(br.load_choices(a, b, os.path.join(d, "none"))), {"x", "z"})
class UpdateIsSafe(unittest.TestCase):
    def test_a_short_download_never_replaces_the_games(self):
        import contextlib, io, tempfile
        import fetch_games as fg
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, "data")); path = os.path.join(d, "data", "games.json")
            before = json.dumps(dict(games=[dict(end=1), dict(end=2)]))
            with open(path, "w") as f: f.write(before)
            saved = fg.ROOT, fg.get, fg.parse, sys.argv
            fg.ROOT, fg.parse, sys.argv = d, lambda x, me: x, ["fetch_games.py", "--user", "someone"]
            serve = lambda *ends: lambda u: dict(archives=["x/2026/01"]) if u.endswith("archives") else dict(games=[dict(end=e) for e in ends])
            try:
                fg.get = serve(2)
                with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit): fg.main()
                with open(path) as f: self.assertEqual(f.read(), before)
                fg.get = serve(3, 2, 1)
                with contextlib.redirect_stdout(io.StringIO()): fg.main()
                with open(path) as f: self.assertEqual([g["end"] for g in json.load(f)["games"]], [1, 2, 3])
            finally: fg.ROOT, fg.get, fg.parse, sys.argv = saved

class UnknownPlayer(unittest.TestCase):
    def test_a_misspelt_username_is_explained(self):
        import fetch_games as fg, urllib.error
        from unittest import mock
        with mock.patch.object(fg.urllib.request, "urlopen", side_effect=urllib.error.HTTPError("u", 404, "", {}, None)):
            with self.assertRaisesRegex(SystemExit, "Check the spelling"): fg.get("https://example.com")

class NginxServesOnlyApp(unittest.TestCase):
    """The network nginx must serve app/ only, so the token and data/ never leave the Mac."""
    def test_config(self):
        conf = open(data("nginx", "nginx.conf")).read()
        roots = [l.split()[1].rstrip(";") for l in conf.splitlines() if l.strip().startswith("root ")]
        self.assertEqual(roots, ["app"])
        self.assertIn("location ~ /\\. { deny all; }", conf)
        self.assertIn("listen 8766;", conf)
        self.assertFalse(os.path.exists(data("app", ".lichess_token")))

    def test_start_twice(self):
        # Regression: a second ./serve-nginx.sh failed with "Address already in use".
        sh = open(data("serve-nginx.sh")).read()
        self.assertIn('kill -0 "$pid"', sh)
        self.assertLess(sh.index("already running"), sh.index('nginx -p "$PWD/" -c nginx/nginx.conf ||'))

class NgrokSharesOnlyApp(unittest.TestCase):
    """ngrok must point at the app's nginx (app/ only), never a folder with data/ or the token."""
    def test_script(self):
        sh = open(data("serve-ngrok.sh")).read()
        self.assertIn("ngrok http 8766", sh)
        self.assertNotIn("file://", sh)

class PlugAndPlay(unittest.TestCase):
    """Other players: their own folder and profile, and the original player's files untouched."""
    def test_default_player_paths(self):
        import player
        old = os.environ.pop("CHESS_COACH_PLAYER", None)
        try:
            self.assertEqual(player.data_dir(), data("data")); self.assertEqual(player.app_data_dir(), data("app", "data"))
            os.environ["CHESS_COACH_PLAYER"] = "Some_Player"
            self.assertEqual(player.data_dir(), data("players", "some_player", "data"))
            os.environ["CHESS_COACH_PLAYER"] = "../data"
            with self.assertRaises(SystemExit): player.data_dir()
        finally:
            os.environ.pop("CHESS_COACH_PLAYER", None)
            if old is not None: os.environ["CHESS_COACH_PLAYER"] = old
    def test_every_format_played_a_lot_is_checked(self):
        import make_profile as mp
        g = lambda tc, n: [dict(tc=tc, rated=True, end=1_700_000_000 + 86400 * i) for i in range(n)]
        e = mp.eval_formats(g("blitz", 500) + g("rapid", 200) + g("bullet", 900) + g("daily", 5))
        self.assertEqual((e["tc"], [x["tc"] for x in e["also"]]), ("rapid", ["blitz"]))      # rapid leads; bullet and a few daily games don't count
        self.assertGreater(e["also"][0]["since"], e["since"])                                  # each from its own last 400 games
        e = mp.eval_formats(g("blitz", 500) + g("rapid", 199))
        self.assertEqual((e["tc"], "also" in e), ("blitz", False)); self.assertEqual(mp.eval_formats([])["tc"], "rapid")
    def test_profile_from_games(self):
        import make_profile as mp
        def g(san, side, res, me=1500, opp=1500, name="Vienna-Game"):
            return dict(san=san.split(), side=side, res=res, me=me, opp=opp, tc="blitz", rated=True, end=len(san), name=name)
        games = ([g("e4 e5 Nc3 Nf6 f4", "w", "W") for _ in range(12)] + [g("e4 e5 Nc3 Nc6 Bc4", "w", "W") for _ in range(4)]
                 + [g("e4 c5 Nf3 d6 d4", "w", "L", name="Sicilian-Defense") for _ in range(10)]
                 + [g("d4 Nf6 c4 e6", "b", "D", name="Indian-Game") for _ in range(11)])
        for i, x in enumerate(games): x["end"] = 1_700_000_000 + i
        p = mp.make(dict(user="someone", games=games))
        self.assertEqual(p["forced"][""], "e4"); self.assertEqual(p["forced"]["e4 e5"], "Nc3"); self.assertEqual(p["forced"]["e4 e5 Nc3 Nf6"], "f4")
        self.assertNotIn("e4 e5 Nc3 Nc6", p["forced"])        # only 4 games: not enough to call it theirs
        self.assertEqual(p["forced"]["d4"], "Nf6"); self.assertEqual(p["eval"]["tc"], "blitz")
        self.assertIn("e4 c5", p["weak"]["w"])                 # 0 of 10 where 50% was expected
        self.assertEqual(p["sections"]["w-e4-e5"], "Vienna Game (1.e4 e5 2.Nc3)")
        import player
        self.assertEqual(player.family("e4 c5 Nf3".split(), "w", p)[0], "w-e4-c5"); self.assertEqual(player.family("c4".split(), "b", p)[0], "b-other")
    def test_server_keeps_players_inside_their_site(self):
        sys.path.insert(0, ROOT)
        import serve
        h = serve.Handler.__new__(serve.Handler)
        self.assertEqual(h.translate_path("/js/main.js"), data("app", "js", "main.js"))
        os.makedirs(serve.site("unit-test-player"), exist_ok=True)
        try:
            self.assertEqual(h.translate_path("/p/unit-test-player/js/main.js"), os.path.join(serve.site("unit-test-player"), "js", "main.js"))
            self.assertTrue(h.translate_path("/p/unit-test-player/../../data/games.json").startswith(serve.site("unit-test-player")))
        finally:
            os.rmdir(serve.site("unit-test-player"))
            if not os.listdir(data("players", "unit-test-player")): os.rmdir(data("players", "unit-test-player"))
            if not os.listdir(data("players")): os.rmdir(data("players"))
    def test_nginx_players_only_get_their_site(self):
        conf = open(data("nginx", "nginx.conf")).read()
        aliases = [l.split("alias ")[1].split(";")[0] for l in conf.splitlines() if " alias " in l]
        self.assertEqual(aliases, ["players/$1/site/$2"])
