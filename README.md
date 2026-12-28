# Chess Coach

[![Tests](https://github.com/viku03/chess-coach/actions/workflows/tests.yml/badge.svg)](https://github.com/viku03/chess-coach/actions/workflows/tests.yml)

A free chess trainer that runs on your Mac and is built from **your own chess.com games**. You give it your username, and it finds what you play, where you go wrong, and what to practise.

**[Try the demo](https://chess-coach.vk-chess.workers.dev/?demo)**: a small one with a made-up player, no account needed.

![The openings trainer: a board with an arrow showing the move to learn, why it's good, and what you've learned so far](docs/images/openings.png)

**What you get**
- **A daily session** of about 45 minutes that mixes everything below.
- **Openings:** the ones you already play, with your weakest lines first.
- **Your blunders as puzzles:** positions from your own games where you missed a clearly better move.
- **Middlegame and endgame puzzles**, plus endgames to play out against the computer.
- **A square drill**, so you can read moves like Nf3 without thinking.
- **Your stats:** rating, results by opening, and when you tend to blunder.

It only reads your public games. It never asks for your chess.com password, and it can't change anything on your account.

**New here?** Start with [Set it up](#set-it-up). **Already set up?** Go to [Run the app](#run-the-app). **No Mac?** See [Only have a phone?](#only-have-a-phone)

| Puzzles by theme | Endings against Stockfish | On a phone |
|---|---|---|
| ![A middlegame puzzle with progress for each theme](docs/images/middlegame.png) | ![Playing out a king and queen ending](docs/images/playout.png) | <img src="docs/images/phone.png" alt="The openings trainer on a phone" width="230"> |

## How it's built
This part is for developers. If you just want to use it, skip to [What you need](#what-you-need).

```mermaid
flowchart LR
    G["chess.com games"] --> P["Python pipeline<br>on your computer"]
    L["Lichess opening<br>statistics"] --> P
    S["Stockfish"] --> P
    P -->|"trainer files"| A["Web app<br>plain JavaScript"]
    P -.->|"online version"| D[("Supabase<br>Postgres + logins")]
    D <-.->|"trainer and progress"| A
    W["Cloudflare"] -.->|"serves the app"| A
```

| Part | Made with |
|---|---|
| **Building a trainer** | Python and Stockfish: finds blunders in your games, checks each puzzle has one clear answer, and builds openings from Lichess statistics |
| **The app** | JavaScript modules with no framework and no build step, spaced repetition, and Stockfish running in the browser |
| **The online version** (optional) | Supabase for logins and data, Cloudflare for the app, both on free plans |
| **Tests** | Python and Node tests on every push, plus privacy tests against a real copy of Supabase |

**Worth a look in the code**
- [Database rules](supabase/migrations) that let each person reach only their own data, and [the tests](tests/test_accounts.py) that try to break them.
- [Syncing](app/js/sync.js) that merges progress from two devices without losing any, and works offline.
- [Uploading](tools/online.py) that stops if a player's data, an email address or a secret key is about to go public.

More detail: [How it works](docs/how-it-works.md) and [the online version](docs/online.md).

## What you need
- A **Mac**. It hasn't been tested on Windows. If you don't have one, [GitHub can build it for you](#only-have-a-phone).
- A **chess.com account** with some games on it. The more you've played, the better it works.
- About **500 MB** of free space, or up to 5 GB if your Mac has never been used for coding.
- About **30 minutes** the first time. Most of that is waiting.

You don't need to know any coding. You'll copy and paste a few lines, and that's it.

## Set it up

### Step 1: Download it
1. At the top of this page, click the green **Code** button, then **Download ZIP**.
2. Open your **Downloads** folder. If you see a `.zip` file, double-click it. You should now have a folder with a name ending in **-main**.
3. Move that folder to where you want to keep it, such as Documents.

### Step 2: Install Homebrew
Homebrew is a free, widely used tool that installs other programs. If you already have it, skip this step.

1. Open the **Terminal** app: press **Cmd + Space**, type `Terminal` and press **Enter**. This is a window where you type commands.
2. Go to [brew.sh](https://brew.sh), copy the command under **Install Homebrew**, paste it into Terminal and press **Enter**.
3. It asks for your Mac password. **Nothing shows while you type it, and that's normal.** Type it and press **Enter**.
4. Wait until it finishes. This can take a while on a new Mac.

### Step 3: Get a free Lichess token
A token is like a key. It lets the app look up which openings people play on Lichess, another free chess site.

1. Make a free account at [lichess.org](https://lichess.org), or log in.
2. Open [this page](https://lichess.org/account/oauth/token/create?description=chess-coach). **Leave every box unticked**, and click the button at the bottom to create the token.
3. Copy the token (it starts with `lip_`) and keep the page open. Lichess only shows it once.

Treat it like a password: don't send it to anyone.

### Step 4: Build your trainer
1. In Terminal, type `cd` and then a **space**. Drag the folder you downloaded from Finder into the Terminal window, and press **Enter**. Terminal is now working inside that folder.
2. Paste this, change `YOUR_USERNAME` to your chess.com username, and press **Enter**:
   ```bash
   bash setup.sh YOUR_USERNAME --quick
   ```
3. When it asks for your Lichess token, paste it and press **Enter**. Nothing shows here either.
4. Leave it running until it says **Done!** It takes about 5 to 15 minutes, depending on your Mac.

That's the setup finished. You only do it once.

## Run the app
Do this every time you want to train:

1. Open **Terminal** (**Cmd + Space**, type `Terminal`, press **Enter**).
2. Type `cd` and then a **space**, drag the Chess Coach folder into the window, and press **Enter**. If you've just finished the setup, you're already in the folder, so skip this.
3. Paste this with your own username, and press **Enter**:
   ```bash
   bash start.sh YOUR_USERNAME
   ```
4. Your browser opens with your trainer. On the **Today** tab, press **Start**.

**Keep the Terminal window open while you train.** If you close the browser tab by accident, go to `http://localhost:8765/p/YOUR_USERNAME/` (your username in small letters) to get back.

**To stop the app**, click on the Terminal window and press **Ctrl + C**. Your progress stays saved.

## Get the full version
The quick build only covers a small part of your openings and your last 30 games. If you like it, run the full build:
```bash
bash setup.sh YOUR_USERNAME
```
It takes a few hours, so leave it overnight with your Mac plugged in and the lid open. You can stop it with **Ctrl + C** and run the same line again later, and it carries on.

## Once a month
This adds your new games and refreshes your puzzles and stats:
```bash
bash update.sh YOUR_USERNAME
```

## Only have a phone?
GitHub can build your trainer on its own computers, for free, and give you a link to it. It takes about 10 minutes of tapping and then some waiting.

**Your trainer will be public.** Anyone who finds the link can see your username, your games, and the mistakes the app found in them. If you don't want that, use a Mac instead.

Do all of this in your phone's **browser**, not the GitHub app. If you can't find something, turn on **Request Desktop Website** in the browser's menu.

1. **Copy the project.** Make a free account at [github.com](https://github.com) and log in. Then open [this page](../../fork) and tap **Create fork**. You now have your own copy, and the next steps all happen there.
2. **Get a Lichess token.** Follow [step 3 above](#step-3-get-a-free-lichess-token) and copy it.
3. **Give your copy the token.** In your copy, go to **Settings**, then **Secrets and variables**, then **Actions**, and tap **New repository secret**. For the name, type `LICHESS_TOKEN`. Paste the token as the secret and tap **Add secret**. Nobody can see it after that, including you.
4. **Turn on your web page.** Still in **Settings**, tap **Pages**. Under **Source**, choose **GitHub Actions**.
5. **Build it.** Tap **Actions** at the top. If GitHub asks, tap the green button to turn workflows on. Tap **Build my trainer** (and **Enable workflow**, if you see it), then **Run workflow**. Type your chess.com username and tap the green **Run workflow** button.
6. **Open it.** Wait about 15 minutes and reload the page. When there's a green tick, tap the run, and your link is under **publish**. Bookmark it.

**Good to know**
- For all your openings, run it again and choose **full**. That takes a few hours, but you can close your phone. If it stops before it's finished, run it again and it carries on.
- It adds your new games once a month. If GitHub emails you that it has paused this, open **Actions** and turn it back on.
- If you get a red cross, tap the run. It says what went wrong and what to do.
- iPhones can delete a website's saved data if you don't open it for a week, so use **Export progress** on the **Today** tab now and then.
- To take it down, go to **Settings** and delete your copy at the bottom of the page.

## Your progress
Your progress is saved in the browser you train in, so **always use the same browser**, and not a private window. Clearing your browsing data deletes it. To back it up or move it to another device, use **Export progress** and **Import progress** at the bottom of the **Today** tab.

## If something goes wrong
| What you see | What to do |
|---|---|
| `Homebrew isn't installed yet` | Do step 2, then run the line again. |
| `No such file or directory` | Terminal isn't in the right folder. Do the first part of step 4 again. |
| `chess.com has no player with that username` | Check the spelling. Use your username, not your display name or email. |
| Lichess refuses your token | Make a new one (step 3), run `rm .lichess_token`, then run setup again. |
| `Setup stopped early` | Run the same line again. It carries on from where it stopped. |
| The page won't open | The app isn't running. Follow [Run the app](#run-the-app) again. |
| It asks whose trainer to open | Type your chess.com username. |

## Good to know
- **Use it to study, not during games.** It has no way to look at a game you're playing, on purpose.
- Everything stays on your computer, unless you set up [the online version](docs/online.md). It only contacts chess.com for your games and Lichess for opening statistics.
- Want to know how it's built, use it on your phone, or change your openings? See [How it works](docs/how-it-works.md).

## Thanks to
[Stockfish](https://stockfishchess.org) (GPL-3.0), [cm-chessboard](https://github.com/shaack/cm-chessboard) (MIT), [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause), [python-chess](https://github.com/niklasf/python-chess) (GPL-3.0), and the [Lichess](https://lichess.org) opening explorer and puzzle database (CC0).

## Licence
[GPL-3.0](LICENSE). You can use, change and share it, as long as what you share stays open under the same licence. The Lichess puzzles are CC0.
