#!/bin/bash
# Collects MacDash status into ~/workspace/macdash-diagnose.txt (token is redacted). Safe to share.
OUT="$HOME/workspace/macdash-diagnose.txt"; cd "$(dirname "$0")"
{
echo "== date"; date; echo "== macOS"; sw_vers 2>&1; uname -m
echo "== python"; which python3; python3 --version 2>&1
echo "== folder"; pwd; ls -la 2>&1 | head -30
echo "== venv"; ls .venv/bin 2>&1 | head -5; ./.venv/bin/python --version 2>&1; ./.venv/bin/python -c "import psutil;print('psutil',psutil.__version__)" 2>&1
echo "== syntax"; ./.venv/bin/python -m py_compile macdash.py hook.py install_hooks.py 2>&1 && echo "py ok"
echo "== config (token hidden)"; sed -E 's/("token": ")[^"]+/\1<hidden>/' ~/.config/macdash/config.json 2>&1
echo "== launchagent"; ls -la ~/Library/LaunchAgents/com.macdash.plist 2>&1; launchctl list 2>&1 | grep -i macdash || echo "not loaded"
echo "== log tail"; tail -25 ~/Library/Logs/macdash.log 2>&1
echo "== listening"; lsof -nP -iTCP:8787 -sTCP:LISTEN 2>&1 | head -3 || true
echo "== local state check"
TK=$(./.venv/bin/python -c "import json,os;print(json.load(open(os.path.expanduser('~/.config/macdash/config.json')))['token'])" 2>/dev/null)
curl -s -m 5 -o /dev/null -w "page http=%{http_code}\n" http://127.0.0.1:8787/ 2>&1
curl -s -m 5 -w "\nstate http=%{http_code}\n" -H "X-Token: $TK" http://127.0.0.1:8787/api/state 2>&1 | head -c 400 | sed "s/$TK/<hidden>/g"
curl -s -m 5 -o /dev/null -w "widget http=%{http_code}\n" -H "X-Token: $TK" http://127.0.0.1:8787/api/widget 2>&1
echo "== lan ip"; ipconfig getifaddr en0 2>&1; ipconfig getifaddr en1 2>&1
echo "== claude hooks"; grep -c "hook.py" ~/.claude/settings.json 2>&1
echo "== hook test (no phone open => empty output is normal)"
echo '{"session_id":"diag1234","cwd":"/tmp","tool_name":"Bash","tool_input":{"command":"echo hi"}}' | ./.venv/bin/python hook.py permission 2>&1; echo "exit=$?"
echo "== sidepanel/other on 5050/5000"; lsof -nP -iTCP:5000 -iTCP:5050 -sTCP:LISTEN 2>&1 | head -4
} > "$OUT" 2>&1
echo "Saved to $OUT - tell Claude it is ready."
