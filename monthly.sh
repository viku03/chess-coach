#!/bin/bash
# Updates everyone's trainers once a month by itself (Mac only). It runs ./online.sh update, which also uploads them.
#   ./monthly.sh on       switch it on: it stays on after a restart
#   ./monthly.sh off      switch it off
#   ./monthly.sh status   is it on, and when did it last work?
#   ./monthly.sh check    what the Mac runs at login and once a day: update if the last one was 30 or more days ago
set -euo pipefail
cd "$(dirname "$0")"
name=local.chess-coach.monthly
plist="$HOME/Library/LaunchAgents/$name.plist"
last=.online/last-update      # ./online.sh update writes it when everything worked
log=.online/monthly.log
say() { osascript -e "display notification \"$1\" with title \"Chess trainer\"" >/dev/null 2>&1 || true; }

case "${1:-}" in
check)
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"      # a scheduled job doesn't get the terminal's PATH
  if [ -f "$last" ] && [ -n "$(find "$last" -mtime -30)" ]; then exit 0; fi
  mkdir -p .online
  if { date && ./online.sh update && date; } > "$log" 2>&1; then say "Everyone's trainers are updated."
  else say "The monthly update had a problem. It tries again tomorrow."; exit 1; fi ;;
on)
  [ "$(uname)" = Darwin ] || { echo "This only works on a Mac."; exit 1; }
  [ -f .env.online ] || { echo "There's no online version yet. See docs/online.md."; exit 1; }
  mkdir -p "$(dirname "$plist")"
  /usr/bin/python3 - "$plist" "$name" "$PWD/monthly.sh" <<'PY'
import plistlib, sys
path, name, script = sys.argv[1:]
with open(path, "wb") as f:      # caffeinate keeps the Mac awake until the update is done
    plistlib.dump(dict(Label=name, ProgramArguments=["/usr/bin/caffeinate", "-i", "/bin/bash", script, "check"],
                       RunAtLoad=True, StartCalendarInterval=dict(Hour=13, Minute=0)), f)
PY
  launchctl bootout "gui/$UID/$name" 2>/dev/null && sleep 1 || true
  launchctl bootstrap "gui/$UID" "$plist"
  echo "On. It checks at login and every day at 13:00, and updates when the last update is 30 or more days old." ;;
off)
  launchctl bootout "gui/$UID/$name" 2>/dev/null || true
  rm -f "$plist"
  echo "Off." ;;
status)
  if launchctl print "gui/$UID/$name" >/dev/null 2>&1; then echo "On."; else echo "Off."; fi
  if [ -f "$last" ]; then echo "Last update that worked: $(date -r "$last" '+%d %b %Y, %H:%M')"; else echo "No update has finished yet."; fi
  if [ -f "$log" ]; then echo "What the last run printed: $log"; fi ;;
*) sed -n 2,6p "$0"; exit 1 ;;
esac
