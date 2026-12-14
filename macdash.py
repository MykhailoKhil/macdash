#!/usr/bin/env python3
"""MacDash: turn an old iPhone into a Mac control panel (stats, task manager, Claude Code approvals, controls).
Local-only, no cloud, no telemetry. Everything is token-protected; the phone can never define or edit commands."""
import hmac, ipaddress, json, os, re, secrets, socket, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
import psutil

HERE = os.path.dirname(os.path.abspath(__file__))
HOME_DIR = os.environ.get("MACDASH_HOME") or os.path.join(os.path.expanduser("~"), ".config", "macdash")
CFG_PATH = os.path.join(HOME_DIR, "config.json")
MAC = sys.platform == "darwin"
WEB = {"/": ("index.html", "text/html; charset=utf-8"), "/app.js": ("app.js", "application/javascript"),
       "/style.css": ("style.css", "text/css"), "/icon.png": ("icon.png", "image/png")}
PROTECTED = {"kernel_task", "launchd", "WindowServer", "loginwindow", "Finder", "Dock", "SystemUIServer"}
RISKY = re.compile(r"\b(sudo|rm\s+-[a-z]*r|mkfs|dd\s+if=|chmod\s+-R|chown\s+-R|curl[^|]*\|\s*(ba|z)?sh|wget[^|]*\|\s*(ba|z)?sh|"
                   r"ssh|scp|git\s+push|git\s+reset\s+--hard|kubectl\s+(delete|apply)|terraform\s+(apply|destroy)|aws\s+\S+\s+(delete|terminate))\b|>\s*/etc/|\.ssh/|\.aws/|\.env\b")

def load_config():
    os.makedirs(HOME_DIR, mode=0o700, exist_ok=True)
    cfg = {}
    if os.path.exists(CFG_PATH):
        try: cfg = json.load(open(CFG_PATH))
        except Exception: cfg = {}
    changed = False
    if not cfg.get("token"): cfg["token"] = secrets.token_urlsafe(18); changed = True
    for k, v in (("port", 8787), ("approval_wait", 45), ("shortcuts", [
        {"id": "example", "label": "Open Terminal", "cmd": ["open", "-a", "Terminal"]}])):
        if k not in cfg: cfg[k] = v; changed = True
    if changed:
        fd = os.open(CFG_PATH, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f: json.dump(cfg, f, indent=2)
    return cfg

CFG = load_config()
TOKEN = CFG["token"]
lock = threading.Lock()
approvals, events, sessions = {}, [], {}
last_seen = [0.0]
fails = {}
net_prev = [psutil.net_io_counters(), time.time()]
vol_cache = [0.0, None]
psutil.cpu_percent(percpu=True)

def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try: s.connect(("10.255.255.255", 1)); return s.getsockname()[0]
    except Exception: return "127.0.0.1"
    finally: s.close()

def local_name():
    if MAC:
        try:
            n = subprocess.run(["scutil", "--get", "LocalHostName"], capture_output=True, text=True, timeout=3).stdout.strip()
            if n: return n + ".local"
        except Exception: pass
    h = socket.gethostname()
    return h if h.endswith(".local") else h.split(".")[0] + ".local"

def client_ok(ip):
    try: a = ipaddress.ip_address(ip.split("%")[0])
    except ValueError: return False
    return a.is_loopback or a.is_private or a.is_link_local or (a.version == 4 and a in ipaddress.ip_network("100.64.0.0/10"))

def host_ok(host):  # blocks DNS-rebinding: only IP literals, localhost, *.local or this machine's name
    h = (host or "").rsplit(":", 1)[0] if not (host or "").startswith("[") else (host or "").split("]")[0].strip("[")
    if not h: return False
    try: ipaddress.ip_address(h); return True
    except ValueError: pass
    return h == "localhost" or h.endswith(".local") or h == socket.gethostname()

def osa(script, timeout=5):
    r = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, timeout=timeout)
    return r.stdout.strip()

def volume():
    now = time.time()
    if not MAC or now - vol_cache[0] < 5: return vol_cache[1]
    try:
        out = osa("set v to get volume settings\nreturn (output volume of v as text) & \",\" & (output muted of v as text)")
        a, b = out.split(","); vol_cache[:] = [now, {"level": int(a), "muted": b.strip() == "true"}]
    except Exception: vol_cache[:] = [now, None]
    return vol_cache[1]

def stats(with_procs):
    now, net = time.time(), psutil.net_io_counters()
    dt = max(now - net_prev[1], 0.001)
    down, up = (net.bytes_recv - net_prev[0].bytes_recv) / dt, (net.bytes_sent - net_prev[0].bytes_sent) / dt
    net_prev[:] = [net, now]
    vm, disk = psutil.virtual_memory(), psutil.disk_usage("/")
    bat = None
    try:
        b = psutil.sensors_battery()
        if b: bat = {"pct": round(b.percent), "plugged": bool(b.power_plugged)}
    except Exception: pass
    s = {"cpu": psutil.cpu_percent(), "cores": psutil.cpu_percent(percpu=True), "mem": vm.percent,
         "mem_used": round(vm.used / 2**30, 1), "mem_total": round(vm.total / 2**30, 1), "disk": disk.percent,
         "down": down, "up": up, "battery": bat, "load": [round(x, 2) for x in os.getloadavg()],
         "uptime": int(now - psutil.boot_time()), "host": socket.gethostname(), "volume": volume()}
    if with_procs:
        procs = []
        for p in psutil.process_iter(["pid", "name", "cpu_percent", "memory_percent"]):
            try:
                i = p.info
                procs.append({"pid": i["pid"], "name": (i["name"] or "?")[:32], "cpu": round(i["cpu_percent"] or 0, 1),
                              "mem": round(i["memory_percent"] or 0, 1)})
            except Exception: pass
        procs.sort(key=lambda x: x["cpu"] + x["mem"] * 0.2, reverse=True)
        s["procs"] = procs[:25]
    return s

def summarize(tool, ti):
    ti = ti if isinstance(ti, dict) else {}
    if tool == "Bash": text = str(ti.get("command", ""))
    elif tool in ("Write", "Edit", "MultiEdit", "NotebookEdit"):
        text = str(ti.get("file_path", "")) + "\n" + str(ti.get("content") or ti.get("new_string") or "")[:300]
    else: text = json.dumps(ti, ensure_ascii=False)
    return text[:700]

def push_event(title, msg):
    with lock:
        events.append({"id": secrets.token_hex(3), "t": int(time.time()), "title": title[:60], "msg": msg[:240]})
        del events[:-20]

def touch_session(d, state):
    sid = str(d.get("session_id", "?"))[:8]
    cwd = os.path.basename(str(d.get("cwd", "")).rstrip("/")) or "?"
    with lock:
        sessions[sid] = {"id": sid, "dir": cwd, "state": state, "t": int(time.time())}
        if len(sessions) > 20:
            for k in sorted(sessions, key=lambda k: sessions[k]["t"])[:-20]: sessions.pop(k, None)

def hook_permission(d):
    if time.time() - last_seen[0] > 10: return {"decision": "none"}   # no phone open -> normal Mac prompt
    tool = str(d.get("tool_name", "?"))[:40]
    detail = summarize(tool, d.get("tool_input"))
    a = {"id": secrets.token_hex(4), "t": int(time.time()), "tool": tool, "detail": detail,
         "dir": os.path.basename(str(d.get("cwd", "")).rstrip("/")) or "?", "risky": bool(RISKY.search(detail)),
         "status": "pending", "decision": None, "ev": threading.Event()}
    with lock: approvals[a["id"]] = a
    touch_session(d, "waiting")
    a["ev"].wait(float(CFG.get("approval_wait", 45)))
    with lock:
        dec = a["decision"] if a["status"] == "answered" else "none"
        a["status"] = "closed"; approvals.pop(a["id"], None)
    return {"decision": dec if dec in ("allow", "deny") else "none"}

def claude_state():
    with lock:
        pend = [{k: a[k] for k in ("id", "t", "tool", "detail", "dir", "risky")} for a in approvals.values() if a["status"] == "pending"]
        return {"approvals": pend, "events": list(events)[-8:],
                "sessions": sorted(sessions.values(), key=lambda s: -s["t"])[:6]}

MEDIA_KEYS = {"key_playpause": 16, "key_next": 17, "key_previous": 18}   # NX_KEYTYPE_PLAY / NEXT / PREVIOUS

def media_key(code):
    """Press a macOS media key (works for YouTube in Chrome, Safari, any 'Now Playing' app). May need Accessibility permission."""
    js = ("ObjC.import('Cocoa');ObjC.import('ApplicationServices');"
          "if(!$.AXIsProcessTrustedWithOptions($({AXTrustedCheckOptionPrompt:true})))throw new Error('NO_ACCESSIBILITY');"
          "function k(c,d){var f=d?0xa00:0xb00;"
          "var e=$.NSEvent.otherEventWithTypeLocationModifierFlagsTimestampWindowNumberContextSubtypeData1Data2("
          "14,{x:0,y:0},f,0,0,0,8,(c<<16)|f,-1);$.CGEventPost(0,e.CGEvent);}k(%d,true);k(%d,false);" % (code, code))
    r = subprocess.run(["osascript", "-l", "JavaScript", "-e", js], capture_output=True, text=True, timeout=6)
    if r.returncode != 0:
        if "NO_ACCESSIBILITY" in (r.stderr or ""):
            raise RuntimeError("Accessibility not allowed. Look at your Mac: allow it for osascript (or add /usr/bin/osascript in Privacy & Security > Accessibility), then press again.")
        raise RuntimeError((r.stderr or "media key failed").strip()[:120])


YT_JS = {
 "key_playpause": "(function(){var v=document.querySelector('video');if(!v)return 'none';if(v.paused){v.play();return 'ok'}v.pause();return 'ok'})()",
 "key_next": "(function(){var b=document.querySelector('.ytp-next-button');if(!b)return 'none';b.click();return 'ok'})()",
 "key_previous": "(function(){var v=document.querySelector('video');if(!v)return 'none';v.currentTime=0;return 'ok'})()",
}
def yt_control(act):
    """Control a YouTube tab in Chrome directly (needs Chrome > View > Developer > Allow JavaScript from Apple Events). Returns True if done."""
    js = YT_JS[act].replace('"', '\\"')
    playing = "(function(){var v=document.querySelector('video');return v&&!v.paused?'P':'N'})()"
    scr = ('if application "Google Chrome" is not running then return "norun"\n'
           'tell application "Google Chrome"\n'
           ' set cands to {}\n'
           ' repeat with w in windows\n repeat with t in tabs of w\n'
           '  if URL of t contains "youtube.com" then\n'
           '   if (execute t javascript "%s") is "P" then\n    return execute t javascript "%s"\n   end if\n'
           '   set end of cands to t\n  end if\n end repeat\n end repeat\n'
           ' if (count of cands) > 0 then return execute (item 1 of cands) javascript "%s"\n'
           ' return "none"\nend tell') % (playing, js, js)
    r = subprocess.run(["osascript", "-"], input=scr, capture_output=True, text=True, timeout=8)
    return r.returncode == 0 and r.stdout.strip() == "ok"

def run_control(d):
    if not MAC: return False, "controls need macOS"
    act = d.get("action")
    try:
        if act == "volume":
            osa("set volume output volume %d" % max(0, min(100, int(d.get("value")))))
        elif act == "mute":
            osa("set volume output muted (not (output muted of (get volume settings)))")
        elif act in ("playpause", "next", "previous"):
            verb = {"playpause": "playpause", "next": "next track", "previous": "previous track"}[act]
            for app in ("Spotify", "Music"):
                if osa('tell application "System Events" to (name of processes) contains "%s"' % app) == "true":
                    osa('tell application "%s" to %s' % (app, verb)); break
        elif act in MEDIA_KEYS:
            if not yt_control(act):
                media_key(MEDIA_KEYS[act])
        elif act == "sleep_display":
            subprocess.run(["pmset", "displaysleepnow"], timeout=5)
        else: return False, "unknown action"
        vol_cache[0] = 0
        return True, "ok"
    except Exception as e: return False, str(e)[:100]

def run_shortcut(sid):
    for s in CFG.get("shortcuts", []):
        if s.get("id") == sid and isinstance(s.get("cmd"), list) and s["cmd"]:
            try:
                r = subprocess.run([str(x) for x in s["cmd"]], capture_output=True, text=True, timeout=20)
                return r.returncode == 0, (r.stdout or r.stderr).strip()[:200]
            except Exception as e: return False, str(e)[:100]
    return False, "no such shortcut"

class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    def log_message(self, *a): pass
    def _send(self, code, body, ctype="application/json"):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store"); self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff"); self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:")
        self.end_headers(); self.wfile.write(b)
    def _json(self, code, obj): self._send(code, json.dumps(obj))
    def _gate(self, need_token=True):
        ip = self.client_address[0]
        if not client_ok(ip) or not host_ok(self.headers.get("Host", "")): self._json(403, {"error": "forbidden"}); return False
        if not need_token: return True
        now = time.time(); f = [t for t in fails.get(ip, []) if now - t < 60]
        if len(f) >= 8: self._json(429, {"error": "too many attempts"}); return False
        if not hmac.compare_digest((self.headers.get("X-Token") or "").encode(), TOKEN.encode()):
            f.append(now); fails[ip] = f; self._json(401, {"error": "bad token"}); return False
        return True
    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if u.path in WEB:
            if not self._gate(False): return
            fn, ct = WEB[u.path]
            try: return self._send(200, open(os.path.join(HERE, "web", fn), "rb").read(), ct)
            except OSError: return self._json(404, {})
        if u.path == "/api/state":
            if not self._gate(): return
            if self.headers.get("X-Client") == "panel": last_seen[0] = time.time()
            s = stats(q.get("procs", ["0"])[0] == "1"); s["claude"] = claude_state()
            s["shortcuts"] = [{"id": x["id"], "label": x.get("label", x["id"])} for x in CFG.get("shortcuts", []) if "id" in x]
            s["mac"] = MAC
            return self._json(200, s)
        if u.path == "/api/widget":
            if not self._gate(): return
            port = int(os.environ.get("MACDASH_PORT") or CFG["port"])
            sc = open(os.path.join(HERE, "web", "widget.js")).read()
            sc = sc.replace("__BASE2__", "http://%s:%d" % (lan_ip(), port)).replace("__BASE__", "http://%s:%d" % (local_name(), port)).replace("__TOKEN__", TOKEN)
            return self._json(200, {"script": sc})
        self._json(404, {})
    def do_POST(self):
        if not self._gate(): return
        if self.headers.get("X-Requested-With") != "macdash" or "application/json" not in (self.headers.get("Content-Type") or ""):
            return self._json(400, {"error": "bad request"})
        try:
            n = min(int(self.headers.get("Content-Length") or 0), 200000)
            d = json.loads(self.rfile.read(n) or b"{}")
            if not isinstance(d, dict): raise ValueError
        except Exception: return self._json(400, {"error": "bad json"})
        p = urlparse(self.path).path
        if p == "/api/claude/permission": return self._json(200, hook_permission(d))
        if p == "/api/claude/event":
            kind = d.get("hook_event_name") or d.get("kind")
            if kind == "Stop":
                touch_session(d, "done"); push_event("Claude finished", os.path.basename(str(d.get("cwd", "")).rstrip("/")) or "a session")
            else:
                touch_session(d, "info"); push_event("Claude needs you", str(d.get("message", "waiting for input")))
            return self._json(200, {"ok": True})
        if p == "/api/answer":
            with lock:
                a = approvals.get(d.get("id"))
                if a and a["status"] == "pending" and d.get("decision") in ("allow", "deny", "local"):
                    a["decision"], a["status"] = d["decision"], "answered"; a["ev"].set()
            return self._json(200, {"ok": True})
        if p == "/api/dismiss":
            with lock: events[:] = [e for e in events if e["id"] != d.get("id") and d.get("id") != "all"]
            return self._json(200, {"ok": True})
        if p == "/api/kill":
            try:
                pid = int(d.get("pid")); pr = psutil.Process(pid)
                if pid <= 1 or pid == os.getpid() or pr.name() in PROTECTED: return self._json(400, {"error": "protected"})
                pr.terminate(); return self._json(200, {"ok": True})
            except Exception as e: return self._json(400, {"error": str(e)[:100]})
        if p == "/api/control": ok, msg = run_control(d); return self._json(200 if ok else 400, {"ok": ok, "msg": msg})
        if p == "/api/shortcut": ok, msg = run_shortcut(d.get("id")); return self._json(200 if ok else 400, {"ok": ok, "msg": msg})
        self._json(404, {})

def main():
    port = int(os.environ.get("MACDASH_PORT") or CFG["port"])
    local_only = "--local-only" in sys.argv
    ip = lan_ip()
    url = "http://%s:%d/?t=%s" % (ip, port, TOKEN)
    alt = "http://%s:%d/?t=%s" % (local_name(), port, TOKEN)
    if "--url" in sys.argv: print(alt + "\n(or, if that does not open: " + url + ")"); return
    print("\nMacDash running. Open on your iPhone (same Wi-Fi):\n  %s\n  (backup: %s)\n" % (alt, url))
    srv = ThreadingHTTPServer(("127.0.0.1" if local_only else "0.0.0.0", port), H)
    srv.daemon_threads = True
    try: srv.serve_forever()
    except KeyboardInterrupt: pass

if __name__ == "__main__": main()
