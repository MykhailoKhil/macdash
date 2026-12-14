// MacDash widget for the Scriptable app (free, App Store).
// Widget parameter (long-press widget > Edit Widget > Parameter):  stats (default) | claude | controls
const BASES = ["__BASE__", "__BASE2__"];
let BASE = BASES[0];
const TOKEN = "__TOKEN__";

async function call(method, path, body) {
  let last = null;
  for (const b of BASES) {
    try {
      const r = new Request(b + path);
      r.method = method;
      r.headers = { "X-Token": TOKEN, "Content-Type": "application/json", "X-Requested-With": "macdash" };
      r.timeoutInterval = 6;
      if (body) r.body = JSON.stringify(body);
      const j = await r.loadJSON();
      BASE = b;
      return j;
    } catch (e) { last = e; }
  }
  throw last;
}
function col(v) { return new Color(v > 85 ? "#ff453a" : v > 60 ? "#ffd60a" : "#30d158"); }
function fmt(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + " MB/s" : Math.round(b / 1024) + " KB/s"; }
function ago(t) { const s = Math.max(0, Math.floor(Date.now() / 1000 - t)); return s < 60 ? s + "s" : s < 3600 ? Math.floor(s / 60) + "m" : Math.floor(s / 3600) + "h"; }
function txt(p, s, size, color, bold) {
  const t = p.addText(s); t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size); t.textColor = color || Color.white(); t.lineLimit = 1; return t;
}
function ring(pct, size) {
  const ctx = new DrawContext(); ctx.size = new Size(size, size); ctx.opaque = false; ctx.respectScreenScale = true;
  const lw = size * 0.12, c = size / 2, r = (size - lw) / 2;
  ctx.setLineWidth(lw);
  ctx.setStrokeColor(new Color("#3a3a3c")); ctx.strokeEllipse(new Rect(lw / 2, lw / 2, size - lw, size - lw));
  const steps = Math.max(2, Math.round(Math.min(pct, 100) * 1.2)), path = new Path();
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + (2 * Math.PI * (Math.min(pct, 100) / 100) * i) / steps;
    const p = new Point(c + r * Math.cos(a), c + r * Math.sin(a));
    if (i === 0) path.move(p); else path.addLine(p);
  }
  ctx.addPath(path); ctx.setStrokeColor(col(pct)); ctx.strokePath();
  return ctx.getImage();
}
function gauge(stack, pct, label, size) {
  const c1 = stack.addStack(); c1.layoutVertically(); c1.centerAlignContent();
  const row = c1.addStack(); row.addSpacer();
  const img = row.addImage(ring(pct, size * 2)); img.imageSize = new Size(size, size); row.addSpacer();
  const t = c1.addText(Math.round(pct) + "% " + label); t.font = Font.boldSystemFont(12); t.textColor = Color.white(); t.centerAlignText();
}
function button(parent, label, action, color) {
  const s = parent.addStack(); s.setPadding(9, 11, 9, 11); s.backgroundColor = new Color(color || "#2c2c2e"); s.cornerRadius = 10;
  s.url = URLScheme.forRunningScript() + "&" + action; s.centerAlignContent();
  const t = s.addText(label); t.font = Font.mediumSystemFont(13); t.textColor = Color.white(); t.lineLimit = 1; return s;
}

async function main() {
  // Tapped a button: run the action on the Mac (this runs inside Scriptable, not the widget)
  const q = args.queryParameters || {};
  if (q.action || q.shortcut) {
    try {
      const res = q.shortcut ? await call("POST", "/api/shortcut", { id: q.shortcut }) : await call("POST", "/api/control", { action: q.action });
      console.log(JSON.stringify(res));
    } catch (e) {
      const n = new Notification(); n.title = "MacDash"; n.body = String((e && e.message) || e); await n.schedule();
    }
    Script.complete(); return;
  }

  const mode = String(args.widgetParameter || "stats").trim().toLowerCase();
  const fam = config.widgetFamily || "medium";
  let s = null, errMsg = "";
  try { s = await call("GET", "/api/state"); } catch (e) { errMsg = String((e && e.message) || e); console.log(errMsg); }
  const w = new ListWidget();
  w.backgroundColor = new Color("#000000");
  w.url = BASE + "/?t=" + TOKEN;
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);

  if (!s) {
    txt(w, "Mac offline", 14, new Color("#ff453a"), true);
    txt(w, errMsg ? errMsg.slice(0, 90) : "Same Wi-Fi?", 10, Color.gray());
  } else if (fam.indexOf("accessory") === 0) {
    const n = s.claude.approvals.length;
    txt(w, mode === "claude" ? (n ? "Claude: " + n + " waiting" : "Claude: idle") : "CPU " + Math.round(s.cpu) + "%  RAM " + Math.round(s.mem) + "%", 13, Color.white(), true);
    if (fam === "accessoryRectangular") txt(w, "↓" + fmt(s.down) + " ↑" + fmt(s.up), 11);
  } else if (mode === "claude") {
    const ap = s.claude.approvals, ss = s.claude.sessions, ev = s.claude.events;
    const head = w.addStack(); head.centerAlignContent();
    txt(head, "Claude", 14, Color.white(), true); head.addSpacer();
    txt(head, ap.length ? "⏳ " + ap.length + " waiting" : "● idle", 11, ap.length ? new Color("#ff9f0a") : new Color("#30d158"));
    w.addSpacer(6);
    if (ap.length) {
      txt(w, ap[0].tool + " · " + ap[0].dir, 13, ap[0].risky ? new Color("#ff453a") : new Color("#ff9f0a"), true);
      const d = w.addText(ap[0].detail.replace(/\s+/g, " ")); d.font = Font.systemFont(11); d.textColor = Color.lightGray(); d.lineLimit = fam === "small" ? 3 : 2;
      w.addSpacer(4); txt(w, "Tap to approve in MacDash", 10, Color.gray());
    } else if (!ss.length) {
      txt(w, "No Claude Code sessions yet", 12, Color.gray());
    } else {
      ss.slice(0, fam === "small" ? 2 : 3).forEach(function (x) {
        const r = w.addStack(); r.centerAlignContent();
        txt(r, (x.state === "waiting" ? "⏳ " : x.state === "done" ? "✓ " : "• ") + x.dir, 12, Color.white(), false); r.addSpacer();
        txt(r, ago(x.t), 11, Color.gray()); w.addSpacer(3);
      });
      if (ev.length && fam !== "small") txt(w, ev[ev.length - 1].title + ": " + ev[ev.length - 1].msg, 10, Color.gray());
    }
  } else if (mode === "controls") {
    txt(w, s.host, 12, Color.gray(), true); w.addSpacer(6);
    const r1 = w.addStack(); r1.layoutHorizontally();
    button(r1, "⏮", "action=key_previous"); r1.addSpacer(6); button(r1, "▶︎", "action=key_playpause", "#0a84ff"); r1.addSpacer(6);
    button(r1, "⏭", "action=key_next");
    if (fam !== "small") { r1.addSpacer(6); button(r1, "🔇", "action=mute"); }
    w.addSpacer(6);
    const r2 = w.addStack(); r2.layoutHorizontally();
    button(r2, "Sleep display", "action=sleep_display");
    (s.shortcuts || []).slice(0, fam === "small" ? 0 : 2).forEach(function (x) { r2.addSpacer(6); button(r2, x.label.slice(0, 12), "shortcut=" + encodeURIComponent(x.id)); });
    w.addSpacer(4); txt(w, "Tap opens Scriptable briefly", 9, Color.gray());
  } else if (fam === "small") {
    const row = w.addStack(); row.layoutHorizontally(); row.centerAlignContent();
    gauge(row, s.cpu, "CPU", 52); row.addSpacer(6); gauge(row, s.mem, "RAM", 52); w.addSpacer(6);
    const n = s.claude.approvals.length;
    const t = txt(w, n ? "⏳ " + n + " approval" + (n > 1 ? "s" : "") : "↓" + fmt(s.down), 11, n ? new Color("#ff9f0a") : Color.gray()); t.centerAlignText();
  } else {
    const head = w.addStack(); head.centerAlignContent();
    txt(head, s.host, 13, Color.white(), true); head.addSpacer();
    const n = s.claude.approvals.length;
    txt(head, n ? "⏳ " + n + " waiting" : "● live", 11, n ? new Color("#ff9f0a") : new Color("#30d158"));
    w.addSpacer(6);
    const row = w.addStack(); row.layoutHorizontally(); row.centerAlignContent();
    gauge(row, s.cpu, "CPU", 64); row.addSpacer(10); gauge(row, s.mem, "RAM", 64); row.addSpacer(14);
    const info = row.addStack(); info.layoutVertically();
    const lines = ["↓ " + fmt(s.down), "↑ " + fmt(s.up), "Disk " + s.disk + "%"];
    if (s.battery) lines.push("Batt " + s.battery.pct + "%" + (s.battery.plugged ? " ⚡" : ""));
    lines.forEach(function (l) { txt(info, l, 12, Color.lightGray()); info.addSpacer(3); });
  }
  if (config.runsInWidget) Script.setWidget(w); else await w.presentMedium();
  Script.complete();
}
await main();
