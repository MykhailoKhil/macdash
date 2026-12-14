#!/usr/bin/env python3
"""Add (or --remove) MacDash's three Claude Code hooks in ~/.claude/settings.json. Makes a timestamped backup first."""
import json, os, shutil, sys, time
here = os.path.dirname(os.path.abspath(__file__))
path = os.path.expanduser("~/.claude/settings.json")
py, hook = os.path.join(here, ".venv", "bin", "python"), os.path.join(here, "hook.py")
MARK = "macdash"
want = {"PermissionRequest": ("permission", 60), "Stop": ("event", 10), "Notification": ("event", 10)}
s = json.load(open(path)) if os.path.exists(path) else {}
if os.path.exists(path): shutil.copy(path, "%s.bak-%d" % (path, int(time.time())))
hooks = s.setdefault("hooks", {})
for ev in want:  # drop any previous MacDash entry (idempotent)
    hooks[ev] = [g for g in hooks.get(ev, []) if not any(hook in h.get("command", "") for h in g.get("hooks", []))]
    if not hooks[ev]: hooks.pop(ev)
if "--remove" not in sys.argv:
    for ev, (mode, to) in want.items():
        hooks.setdefault(ev, []).append({"hooks": [{"type": "command", "command": '"%s" "%s" %s' % (py, hook, mode), "timeout": to}]})
if not hooks: s.pop("hooks")
os.makedirs(os.path.dirname(path), exist_ok=True)
json.dump(s, open(path, "w"), indent=2)
print("Hooks removed." if "--remove" in sys.argv else "Hooks installed in " + path + " (backup saved next to it).")
