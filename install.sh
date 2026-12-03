#!/bin/sh
# Installs (or with --uninstall removes) the launchd agent that runs publish.sh when /sound's files change in the app.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; APP="${APP:-$HOME/yale/f26/core/anikaNhugh/public}"
PL="$HOME/Library/LaunchAgents/local.sound-sequencer.publish.plist"; LOG="$HOME/Library/Logs/sound-sequencer.log"
launchctl bootout "gui/$(id -u)" "$PL" 2>/dev/null || true
[ "$1" = --uninstall ] && { rm -f "$PL"; echo removed; exit 0; }
WATCH=""
for f in sound.html sound-editor.js kit.js sheet.js timeline.js reactive.js sound.js rsvp.js sounds/tick.wav; do WATCH="$WATCH<string>$APP/$f</string>"; done
cat > "$PL" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>local.sound-sequencer.publish</string>
<key>ProgramArguments</key><array><string>/bin/sh</string><string>$HERE/publish.sh</string></array>
<key>WatchPaths</key><array>$WATCH</array>
<key>ThrottleInterval</key><integer>30</integer>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
<key>StandardOutPath</key><string>$LOG</string><key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
P
launchctl bootstrap "gui/$(id -u)" "$PL"
echo "installed: publishes when /sound's files change (log $LOG)"
