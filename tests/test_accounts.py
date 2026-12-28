"""Privacy between accounts, tried for real on the test copy of Supabase (npx supabase start). Skipped when it isn't running.
supabase/.env.local holds the test copy's own keys; this never touches the real project."""
import json, os, sys, unittest, urllib.error, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import online

S = online.settings(os.path.join(ROOT, "supabase", ".env.local"))
URL, KEY = S.get("SUPABASE_URL", ""), S.get("SUPABASE_PUBLISHABLE_KEY", "")

def call(method, path, body=None, token=None, prefer="return=representation"):
    req = urllib.request.Request(URL + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"apikey": KEY, "Content-Type": "application/json", "Prefer": prefer, **({"Authorization": "Bearer " + token} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=10) as r: return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e: return e.code, None

def running():
    if not URL.startswith("http://127.0.0.1:"): return False
    try: return call("GET", "/auth/v1/health")[0] == 200
    except OSError: return False

@unittest.skipUnless(running() or os.environ.get("NEED_SUPABASE"), "the test copy of Supabase isn't running")
class Accounts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sb, cls.ids, cls.tokens = online.Supabase(S), {}, {}
        for n in ("ann", "bob"):
            old = cls.sb.user(f"{n}@example.com")
            if old: cls.sb.call("DELETE", f"/auth/v1/admin/users/{old['id']}")
            cls.ids[n] = cls.sb.call("POST", "/auth/v1/admin/users", dict(email=f"{n}@example.com", password=n + "-test-password", email_confirm=True))["id"]
            cls.sb.upload(cls.ids[n], n, {"puzzles": {"puzzles": [n]}})
            cls.tokens[n] = call("POST", "/auth/v1/token?grant_type=password", dict(email=f"{n}@example.com", password=n + "-test-password"))[1]["access_token"]
            assert call("POST", "/rest/v1/progress", dict(user_id=cls.ids[n], data={"of": n}), cls.tokens[n])[0] == 201
    @classmethod
    def tearDownClass(cls):
        for i in cls.ids.values(): cls.sb.call("DELETE", f"/auth/v1/admin/users/{i}")

    def test_each_person_sees_only_their_own(self):
        for n in ("ann", "bob"):
            self.assertEqual([r["username"] for r in call("GET", "/rest/v1/trainers?select=*", token=self.tokens[n])[1]], [n])
            self.assertEqual([r["data"] for r in call("GET", "/rest/v1/progress?select=*", token=self.tokens[n])[1]], [{"of": n}])
    def test_asking_for_someone_elses_gives_nothing(self):
        for table in ("trainers", "progress"):
            self.assertEqual(call("GET", f"/rest/v1/{table}?user_id=eq.{self.ids['bob']}", token=self.tokens["ann"]), (200, []))
    def test_nobody_can_write_to_someone_elses_progress(self):
        bob, ann = self.ids["bob"], self.tokens["ann"]
        self.assertEqual(call("PATCH", f"/rest/v1/progress?user_id=eq.{bob}", dict(data={"of": "hacked"}), ann)[1], [])
        self.assertIn(call("POST", "/rest/v1/progress", dict(user_id=bob, data={}), ann)[0], (401, 403, 409))
        self.assertIn(call("PATCH", f"/rest/v1/progress?user_id=eq.{self.ids['ann']}", dict(user_id=bob), ann)[0], (401, 403, 409))     # hand your row to someone else
        self.assertIn(call("DELETE", f"/rest/v1/progress?user_id=eq.{bob}", token=ann)[0], (401, 403))
        self.assertEqual(self.sb.call("GET", f"/rest/v1/progress?user_id=eq.{bob}")[0]["data"], {"of": "bob"})
    def test_trainers_are_read_only(self):
        me, ann = self.ids["ann"], self.tokens["ann"]
        for method, path, body in (("PATCH", f"/rest/v1/trainers?user_id=eq.{me}", dict(username="x")), ("DELETE", f"/rest/v1/trainers?user_id=eq.{me}", None),
                                   ("POST", "/rest/v1/trainers", dict(user_id=me, username="x", files={}))):
            self.assertIn(call(method, path, body, ann)[0], (401, 403), method)
    def test_strangers_get_nothing(self):
        for table in ("trainers", "progress"): self.assertIn(call("GET", f"/rest/v1/{table}?select=*")[0], (401, 403))
    def test_strangers_cant_sign_up(self):
        code, _ = call("POST", "/auth/v1/signup", dict(email="stranger@example.com", password="a-long-password-1"))
        self.assertIn(code, (400, 403, 422)); self.assertIsNone(self.sb.user("stranger@example.com"))
    def test_changing_a_password_needs_the_old_one(self):
        self.assertNotEqual(call("PUT", "/auth/v1/user", dict(password="another-password-1"), self.tokens["bob"])[0], 200)
    def test_deleting_an_account_deletes_its_data(self):
        i = self.sb.call("POST", "/auth/v1/admin/users", dict(email="gone@example.com", password="gone-test-password", email_confirm=True))["id"]
        self.sb.upload(i, "gone", {}); self.sb.call("DELETE", f"/auth/v1/admin/users/{i}")
        self.assertEqual(self.sb.call("GET", f"/rest/v1/trainers?user_id=eq.{i}"), [])
