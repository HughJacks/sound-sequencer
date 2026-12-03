#!/bin/sh
# Copies /sound's files from the app (anikaNhugh/public) as they are; share.js (this folder's own) stands in for the
# server. Run after changing the sound page in the app, then commit and push: GitHub Pages serves this folder.
set -e
APP="${APP:-$HOME/yale/f26/core/anikaNhugh/public}"
cd "$(dirname "$0")"
cp "$APP/sound.html" index.html
for f in sound-editor.js kit.js sheet.js timeline.js reactive.js sound.js rsvp.js; do cp "$APP/$f" "$f"; done
mkdir -p vendor/webchuck sounds
cp "$APP"/vendor/webchuck/* vendor/webchuck/
cp "$APP/sounds/tick.wav" sounds/
echo "copied from $APP"
