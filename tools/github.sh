#!/bin/bash
# The steps of .github/workflows/trainer.yml, which builds a trainer on GitHub instead of on someone's own computer:
#   bash tools/github.sh restore | check | install | build | save | site
# Finished work (players/ and the explorer cache) is kept on the trainer-data branch, always as a single commit.
set -euo pipefail
cd "$(dirname "$0")/.."
BRANCH=trainer-data
event=${GITHUB_EVENT_NAME:-workflow_dispatch}
out() { echo "$1" >> "${GITHUB_OUTPUT:-/dev/stdout}"; }
stop() { echo "::error::$1"; echo "$1" >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"; exit 1; }
built() { for d in players/*/site; do if [ -d "$d" ]; then basename "$(dirname "$d")"; fi; done; }

case "${1:-}" in
restore)
  rc=0; git ls-remote --exit-code origin "refs/heads/$BRANCH" >/dev/null || rc=$?
  if [ $rc -eq 0 ]; then
    git fetch -q --depth 1 origin "refs/heads/$BRANCH"
    git show FETCH_HEAD:state.tar.gz | tar xz
    echo "Carrying on from the last build: $(built | tr '\n' ' ')"
  elif [ $rc -ne 2 ]; then stop "GitHub couldn't read the last build. Run this again."; fi      # 2 = no such branch yet
  if [ "$event" = schedule ] && [ -z "$(built)" ]; then echo "Nothing built here yet, so nothing to update."; out work=no; else out work=yes; fi ;;
check)      # everything that would otherwise only fail after a long wait
  if [ "$event" != schedule ]; then
    name=$(printf '%s' "${PLAYER_NAME:-}" | tr -d '[:space:]')
    [[ "$name" =~ ^[A-Za-z0-9_-]{1,40}$ ]] || stop "That isn't a chess.com username. Use your username, not your display name or email."
    [ -n "${LICHESS_TOKEN:-}" ] || stop "There's no Lichess token yet. Add it as a secret called LICHESS_TOKEN (README, Only have a phone?, step 3)."
    code=$(curl -s -o /dev/null -w '%{http_code}' -m 30 -H "Authorization: Bearer $(printf '%s' "$LICHESS_TOKEN" | tr -d '[:space:]')" \
      "https://lichess.org/api/account" || true)      # the explorer itself answers a wrong token too
    [ "$code" != 401 ] || stop "Lichess refused your token. Make a new one and update the LICHESS_TOKEN secret."
  fi
  pages=$(gh api "repos/$GITHUB_REPOSITORY/pages" --jq .build_type 2>/dev/null || true)
  [ "$pages" = workflow ] || stop "GitHub Pages isn't on yet. In Settings, Pages, set Source to GitHub Actions, then run this again." ;;
install)
  sudo apt-get update -qq
  sudo apt-get install -y -qq stockfish python3-venv >/dev/null
  python3 -m venv .venv
  .venv/bin/python -m pip install --quiet --disable-pip-version-check chess ;;
build)
  export PATH="$PATH:/usr/games"      # where Ubuntu puts Stockfish
  if [ "$event" = schedule ]; then
    for p in $(built); do bash update.sh "$p"; done
  else
    name=$(printf '%s' "$PLAYER_NAME" | tr -d '[:space:]')
    if [ "${SIZE:-quick}" = full ]; then bash setup.sh "$name"; else bash setup.sh "$name" --quick; fi
  fi ;;
save)
  if [ ! -d players ]; then echo "Nothing to keep."; exit 0; fi
  mkdir -p data/cache
  tmp=$(mktemp -d)
  tar czf "$tmp/state.tar.gz" players data/cache
  git -C "$tmp" init -q -b "$BRANCH"
  git -C "$tmp" add state.tar.gz
  git -C "$tmp" -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -qm "Trainer data"
  git -C "$tmp" push -q --force "${STATE_REMOTE:-https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY.git}" "$BRANCH"
  echo "Kept $(du -h "$tmp/state.tar.gz" | cut -f1). If the build stopped early, run it again and it carries on from here." ;;
site)
  .venv/bin/python tools/build_site.py _site
  out ready=yes ;;
*) sed -n 2,4p "$0"; exit 1 ;;
esac
