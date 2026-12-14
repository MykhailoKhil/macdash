# MacDash

Turn an old iPhone into a **control panel for your Mac**: live CPU/RAM/network stats, a task manager, a clock, media and volume controls, and **Allow / Deny buttons for Claude Code permission prompts**. Everything runs locally on your Mac and your Wi-Fi. No cloud, no accounts, no app to install on the phone (a Home Screen widget is optional, via the free Scriptable app).

![MacDash pages](docs/overview.png)

| Clock | Stats | Claude | Controls | Tasks |
|---|---|---|---|---|
| ![](docs/clock.png) | ![](docs/stats.png) | ![](docs/claude.png) | ![](docs/controls.png) | ![](docs/tasks.png) |

Landscape works too. Rotate the phone and the layout rearranges:

| Stats | Claude |
|---|---|
| ![](docs/stats-landscape.png) | ![](docs/claude-landscape.png) |

## What it does

Swipe left and right between five pages (or tap the bar at the bottom):

| Page | What you get |
|---|---|
| **Clock** | Big clock and date, CPU/RAM/battery pills. Tap to dim the screen. Nice on a desk or charging dock. |
| **Stats** | CPU and memory rings, 1-minute CPU history, per-core bars, network up/down, disk, battery, load, uptime. |
| **Claude** | Approve or deny Claude Code permission requests from your phone, see which sessions are waiting or finished. |
| **Controls** | Volume and mute, **Now playing** buttons (YouTube in Chrome, Safari, Spotify...), Spotify/Music buttons, sleep Mac display, your own shortcuts, the widget script. |
| **Tasks** | Top processes with a Quit button. |

Optional **Home Screen / Lock Screen widgets** (Small and Medium) show stats, Claude status or control buttons.

## Requirements

- A Mac (Apple Silicon or Intel), a recent macOS with `python3` installed.
- An iPhone or iPad on the **same Wi-Fi** as the Mac. Any iOS version with Safari works.
- Optional: [Scriptable](https://apps.apple.com/app/scriptable/id1405459188) (free) for widgets, [Claude Code](https://claude.com/claude-code) for the Claude page.

## Install

On the Mac, in Terminal:

```bash
git clone https://github.com/MykhailoKhil/macdash.git ~/workspace/macdash
cd ~/workspace/macdash
./install.sh
```

The installer:
1. creates a private Python virtualenv and installs `psutil` (the only dependency),
2. generates a random access token in `~/.config/macdash/config.json` (permissions `0600`),
3. asks **y/N** whether to start MacDash automatically at login (a LaunchAgent called `com.macdash`),
4. asks **y/N** whether to add the Claude Code hooks to `~/.claude/settings.json` (a timestamped backup is made first),
5. prints your private URL, for example `http://MacBook-Pro.local:8787/?t=<token>`.

Nothing is changed without your yes. Run `./uninstall.sh` to remove everything.

## Set up the iPhone

1. Open the printed URL in **Safari** on the iPhone (same Wi-Fi).
2. Tap **Share > Add to Home Screen**. MacDash now opens full screen like an app.
3. Settings > Display & Brightness > Auto-Lock > **Never**, and keep the phone on a charger. (The phone page must stay awake to receive Claude approval requests.)
4. The first time, allow **Local Network** access if iOS asks.

Use the `.local` URL. It keeps working when the Mac's IP address changes. The installer also prints an IP-based backup URL.

## Claude Code approvals

When the hooks are installed, Claude Code asks MacDash before running a tool that needs permission. If your phone page is open, the request appears as an orange banner with **Allow**, **Deny** and **On Mac** (hand it back to the normal Mac prompt).

How it stays safe:
- Nothing is ever approved automatically. No answer within 45 seconds, no phone page open, or MacDash not running: you get Claude's normal Mac prompt.
- Risky-looking commands are highlighted in red.
- Finished sessions show up under **Notices** so you know when Claude is done.

Restart running Claude Code sessions after installing so they load the hooks. To add or remove the hooks later: `python3 install_hooks.py` / `python3 install_hooks.py --remove`.

## Now playing buttons (YouTube and other media)

Controls > **Now playing** has previous, play/pause and next buttons.

For **YouTube in Chrome**, MacDash talks to the tab directly, so it works even when Chrome is in the background. Turn this on once:

> Chrome menu bar > **View > Developer > Allow JavaScript from Apple Events**

Then the buttons do this:
- **Play/pause** toggles the YouTube tab that is playing (or the first YouTube tab).
- **Next** clicks YouTube's "next video" button.
- **Previous** restarts the current video.

Without a YouTube tab, MacDash falls back to the Mac's media keys. macOS may require **Accessibility** permission for that (System Settings > Privacy & Security > Accessibility > add `/usr/bin/osascript`), and it does not work reliably on every macOS version. The Chrome setting lets any program you run script your Chrome tabs, so switch it off again if you stop using this feature.

## iPhone widgets

Web pages cannot be iOS widgets, so MacDash uses the free **Scriptable** app to draw one from the same data.

1. In MacDash, swipe to **Controls** and tap **Show widget script**. It fills in your Mac's address and token and copies it.
2. In Scriptable: tap **+**, paste, name it **MacDash**, and **run it once**. Allow **Local Network** when asked.
3. Home Screen: long-press > **+** > Scriptable > Small or Medium > Edit Widget > Script: **MacDash**.
4. Choose the widget type in the widget's **Parameter** field: empty or `stats` for CPU/RAM/network, `claude` for sessions and pending approvals, `controls` for media, mute, sleep and shortcut buttons.

Lock Screen widgets (iOS 16+) work too. iOS refreshes widgets every few minutes at its own pace, so they are not live. The app page is.
The script contains your token. Don't share it. Regenerate it from the Controls tab if your Mac's address changes.

## Your own shortcuts

Edit `~/.config/macdash/config.json` on the Mac and restart MacDash:

```json
{
  "shortcuts": [
    {"id": "term", "label": "Open Terminal", "cmd": ["open", "-a", "Terminal"]},
    {"id": "mon", "label": "Activity Monitor", "cmd": ["open", "-a", "Activity Monitor"]}
  ]
}
```

`cmd` is an argument list (no shell). The phone can only run shortcuts you defined here. It can never create or edit them.

## Everyday commands

```bash
launchctl kickstart -k gui/$(id -u)/com.macdash     # restart MacDash
./.venv/bin/python macdash.py --url                  # print your URL again
./.venv/bin/python macdash.py --local-only           # run bound to 127.0.0.1 only
./diagnose.sh                                        # write a report to ~/workspace/macdash-diagnose.txt (token redacted)
./uninstall.sh                                       # remove autostart, hooks and config
```

## Troubleshooting

| Problem | Fix |
|---|---|
| Phone says offline | Same Wi-Fi? Open the `.local` URL. Some routers block device-to-device traffic ("AP/client isolation"); turn that off. |
| Widget says "Mac offline" | Run the script once inside Scriptable and allow **Local Network**. Regenerate the script if the Mac's IP changed. |
| No approvals appear | Restart Claude Code sessions, keep the MacDash page open and awake on the phone, run `./diagnose.sh` and check that 3 hooks are listed. |
| Play button does nothing | Turn on Chrome's **Allow JavaScript from Apple Events** (see above) and make sure a YouTube tab is open. |
| Volume, sleep and shortcuts do nothing | These only work on macOS. Check `./diagnose.sh`. |
| Port in use | Change `"port"` in `~/.config/macdash/config.json`. (Port 5000 is taken by AirPlay Receiver on recent macOS; MacDash uses 8787.) |

## Security model

MacDash can act on your Mac, so it is deliberately strict:

- Every API call needs your random token (`X-Token` header, compared in constant time). 8 wrong tries per minute per IP, then blocked.
- Only private, LAN or Tailscale client addresses are accepted. A Host-header allowlist blocks DNS-rebinding attacks.
- State-changing requests need a custom header and a JSON content type (blocks cross-site requests).
- The phone cannot define commands. It can only trigger shortcuts that you wrote in `config.json`.
- No third-party scripts or fonts. Strict Content-Security-Policy. All text is rendered with `textContent`, so a hostile command string cannot inject HTML.
- Claude hooks **fail open**: if anything is wrong you get the normal Mac prompt. Nothing is auto-allowed.
- Not included on purpose: reading Claude or OAuth tokens, clipboard sharing, remote keystrokes or screen sharing.
- It is plain HTTP on your LAN. Use it on a Wi-Fi network you trust, or over [Tailscale](https://tailscale.com). `--local-only` binds to 127.0.0.1.

If you find a security problem, please open an issue or contact the author privately.

## How it works

```
iPhone (Safari PWA / Scriptable widget)  --HTTP + token-->  macdash.py (Python stdlib server + psutil)  <--long-poll--  Claude Code hook
```

- `macdash.py`: HTTP server, stats, controls, approval queue.
- `web/`: the phone page (vanilla JavaScript, CSS scroll-snap pager, SVG rings), plus `widget.js` for Scriptable.
- `hook.py`: the Claude Code hook. It waits up to 45 s for your answer and prints the decision as JSON, or nothing to fall back to the Mac prompt.
- `install.sh`, `install_hooks.py`, `uninstall.sh`, `diagnose.sh`: setup and maintenance.

## License

MIT, see [LICENSE](LICENSE). Not affiliated with Anthropic, Apple or Google.
