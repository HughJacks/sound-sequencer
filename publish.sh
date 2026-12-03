#!/bin/sh
# Brings the hosted page up to date: copies /sound's files from the app (sync.sh) and, if anything changed, commits
# and pushes (GitHub Pages rebuilds in a minute). Run by the launchd agent local.sound-sequencer.publish whenever those
# files change in the app (install.sh); safe to run by hand.
set -e
cd "$(dirname "$0")"
sleep 5 # an edit is often several saves: let them land
./sync.sh >/dev/null
[ -z "$(git status --porcelain)" ] && exit 0
git add -A
git commit -qm "Sync from the app's /sound ($(date '+%Y-%m-%d %H:%M'))"
git push -q
echo "$(date '+%F %T') published $(git rev-parse --short HEAD)"
