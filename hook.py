#!/usr/bin/env python3
"""Claude Code hook for MacDash. Usage: hook.py permission | event
Fails open and silent: if MacDash is down or no phone is open, Claude Code shows its normal prompt."""
import json, os, sys, urllib.request
cfgp = os.path.join(os.environ.get("MACDASH_HOME") or os.path.expanduser("~/.config/macdash"), "config.json")
try:
    cfg = json.load(open(cfgp)); data = json.load(sys.stdin)
except Exception: sys.exit(0)
mode = sys.argv[1] if len(sys.argv) > 1 else "event"
req = urllib.request.Request("http://127.0.0.1:%d/api/claude/%s" % (cfg["port"], "permission" if mode == "permission" else "event"),
    data=json.dumps(data).encode(), method="POST",
    headers={"Content-Type": "application/json", "X-Token": cfg["token"], "X-Requested-With": "macdash"})
try:
    with urllib.request.urlopen(req, timeout=float(cfg.get("approval_wait", 45)) + 8) as r:
        res = json.load(r)
except Exception: sys.exit(0)
if mode == "permission" and res.get("decision") in ("allow", "deny"):
    dec = {"behavior": "allow"} if res["decision"] == "allow" else {"behavior": "deny", "message": "Denied from MacDash on your phone."}
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": dec}}))
