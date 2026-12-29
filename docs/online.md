# The online version

The app goes on Cloudflare, and accounts, trainers and progress go on Supabase. Both are on free plans. Everyone logs in with their own email and password and can only reach their own data. Trainers are still built on your Mac.

## Set it up (once)

### 1. Connect to Supabase
```bash
npx supabase@latest login
npx supabase@latest link --project-ref YOUR_PROJECT_REF
```

### 2. Make the tables and turn sign-ups off
Preview it, then do it:
```bash
npx supabase@latest db push --dry-run --remote
npx supabase@latest db push --remote
npx supabase@latest config push
```
Until sign-ups are off, strangers can make an account. They'd find nothing in it.

### 3. Add the secret key
Open `.env.online` in this folder and paste the secret key from Supabase (**Project Settings**, then **API Keys**) after `SUPABASE_SECRET_KEY=`. It can read and change everything, so it stays in that file. Git ignores it.

### 4. Put the app online
```bash
./online.sh
```

### 5. Give yourself an account
```bash
./online.sh add YOUR_EMAIL YOUR_CHESS_USERNAME
```
It shows a starting password once. Log in on your link and change it at the bottom of the **Today** tab.

### 6. Bring your progress over
In the version on your Mac, use **Export progress** on the **Today** tab. In the online one, use **Import progress**. After that it syncs by itself.

## Add a friend
```bash
./setup.sh THEIR_USERNAME
./online.sh add THEIR_EMAIL THEIR_USERNAME
```
Send them the link and their starting password. Ask them to change it.

If someone forgets their password, there's no reset email. In Supabase, open **Authentication**, then **Users**, and set a new one, or remove and add them again (which deletes their progress).

## Other commands
| Command | What it does |
|---|---|
| `./online.sh update` | Adds everyone's new games and uploads their trainers. Run it once a month. |
| `./monthly.sh on` | Runs that update by itself every 30 days (Mac only), also after a restart. If your Mac was off, it catches up when you next log in. `./monthly.sh off` stops it, `./monthly.sh status` shows when it last worked. |
| `./online.sh people` | Shows who has an account |
| `./online.sh remove EMAIL` | Deletes someone's account, trainer and progress for good |
| `./online.sh` | Puts the newest version of the app online |

## Good to know
- Supabase pauses a free project after a week without use. Open it on supabase.com to wake it up. Until then the app still opens for anyone who has used it on that device, and their progress goes up later.
- You're holding other people's emails, so only add people who are happy with that, and remove anyone who asks.

## How it works
- `app/js/online.js` logs in, fetches the trainer and starts the app. `app/js/sync.js` merges progress between devices.
- `supabase/migrations/` holds the tables and the rules that keep people apart.
- `tools/online.py` uploads trainers and prepares the public files. It stops if a player's data, an email address or a secret key is among them.
- To test the privacy rules, start Docker, run `tools/test_supabase.sh`, then the tests. `tests/test_accounts.py` is skipped when the test copy isn't running. GitHub runs it on every push.
