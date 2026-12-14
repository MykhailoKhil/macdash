#!/bin/bash
cd "$(dirname "$0")"
launchctl bootout "gui/$(id -u)/com.macdash" 2>/dev/null; rm -f "$HOME/Library/LaunchAgents/com.macdash.plist"
[ -x .venv/bin/python ] && ./.venv/bin/python install_hooks.py --remove
echo "Removed autostart and hooks. Your config stays in ~/.config/macdash (delete it to drop the token)."
