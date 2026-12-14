#!/bin/bash
# MacDash installer (macOS). Safe to re-run. Asks before every change outside this folder.
set -e
cd "$(dirname "$0")"; DIR="$(pwd)"
ask() { printf '%s [y/N] ' "$1"; read -r a </dev/tty; case "$a" in [Yy]*) return 0;; *) return 1;; esac; }
[ -d .venv ] || python3 -m venv .venv
./.venv/bin/pip install -q -r requirements.txt 2>&1 | grep -v -i "notice\|cache entry" || true
./.venv/bin/python macdash.py --url >/dev/null   # creates ~/.config/macdash/config.json (0600) with your private token
echo "Core installed."

if ask "Start MacDash automatically at login (LaunchAgent)?"; then
  P="$HOME/Library/LaunchAgents/com.macdash.plist"; mkdir -p "$HOME/Library/LaunchAgents"
  cat > "$P" <<PL
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>com.macdash</string>
<key>ProgramArguments</key><array><string>$DIR/.venv/bin/python</string><string>$DIR/macdash.py</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>$HOME/Library/Logs/macdash.log</string><key>StandardErrorPath</key><string>$HOME/Library/Logs/macdash.log</string></dict></plist>
PL
  launchctl bootout "gui/$(id -u)/com.macdash" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$P" && echo "Autostart on (log: ~/Library/Logs/macdash.log)."
else
  echo "Run it manually with: $DIR/.venv/bin/python $DIR/macdash.py"
fi

if ask "Add MacDash hooks to ~/.claude/settings.json (approve Claude Code prompts from the phone)? A backup is made."; then
  ./.venv/bin/python install_hooks.py
fi
sleep 1
echo; echo "Open this on your iPhone (same Wi-Fi), then Share > Add to Home Screen:"
./.venv/bin/python macdash.py --url
echo "(Allow incoming connections if macOS asks. Set iPhone Auto-Lock to Never and keep it plugged in.)"
