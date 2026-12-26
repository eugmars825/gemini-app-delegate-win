#!/usr/bin/env python3
"""Generate rounded-corner app icon and 4 Jalousie Gloam product screenshots.

Outputs:
  assets/icon.png                          (512x512 RGBA, transparent rounded corners r=116)
  assets/screenshots/01-cli-doctor.png     (1200x750 RGBA, transparent rounded corners r=28)
  assets/screenshots/02-quota-fallback.png (1200x750 RGBA, transparent rounded corners r=28)
  assets/screenshots/03-dual-mode-mcp.png  (1200x750 RGBA, transparent rounded corners r=28)
  assets/screenshots/04-release-install.png(1200x750 RGBA, transparent rounded corners r=28)

Uses Playwright Chromium for sharp layout/typography rendering and Pillow 4x
supersampled alpha masking so every outer corner is cleanly transparent both
on GitHub README.md and inside the web showcase.
"""

from __future__ import annotations

import base64
import io
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = REPO_ROOT / "assets"
SHOTS_DIR = ASSETS_DIR / "screenshots"

# Jalousie Gloam 32-stop day ramp from DESIGN.md
RAMP_32 = [
    "#121F45", "#182650", "#2D3A70", "#6E6295", "#DD9693", "#F7C99C", "#F4DDB8", "#DFE2D0",
    "#C7E0E4", "#B5D8E5", "#A7D1E4", "#9CCBE3", "#95C7E2", "#92C5E2", "#93C6E0", "#9AC8DE",
    "#A6CCD9", "#B6D1D2", "#CBD8CA", "#E0D8B2", "#F1CD84", "#F7B160", "#EF824B", "#BC515D",
    "#663F72", "#333165", "#19234F", "#151F46", "#111B3D", "#0E1835", "#0D1632", "#0C152F",
]

ICON_SLATS_TOP = ["#14224A", "#33407A", "#86709F", "#E79A92", "#F7C79A", "#B5D8E5"]
ICON_SLATS_BOT = ["#92C5E2", "#F8C871", "#F5924A", "#BC515D", "#333165", "#0C152F"]


def mix_hex(a: str, b: str, t: float) -> str:
    ah, bh = a.lstrip("#"), b.lstrip("#")
    ar, ag, ab = int(ah[0:2], 16), int(ah[2:4], 16), int(ah[4:6], 16)
    br, bg, bb = int(bh[0:2], 16), int(bh[2:4], 16), int(bh[4:6], 16)
    r = round(ar + (br - ar) * t)
    g = round(ag + (bg - ag) * t)
    bl = round(ab + (bb - ab) * t)
    return f"#{r:02X}{g:02X}{bl:02X}"


def slat_bg(hex_color: str) -> str:
    c0 = mix_hex(hex_color, "#FFFFFF", 0.30)
    c28 = hex_color
    c86 = mix_hex(hex_color, "#000000", 0.13)
    c100 = mix_hex(hex_color, "#000000", 0.46)
    return f"linear-gradient(180deg, {c0} 0%, {c28} 28%, {c86} 86%, {c100} 100%)"


def apply_rounded_alpha(png_bytes: bytes, radius: int, target_size: tuple[int, int]) -> Image.Image:
    """Apply a 4x supersampled rounded-rectangle alpha mask and verify RGBA corners."""
    img = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
    if img.size != target_size:
        img = img.resize(target_size, Image.Resampling.LANCZOS)
    w, h = img.size
    ss = 4
    mask_hi = Image.new("L", (w * ss, h * ss), 0)
    draw = ImageDraw.Draw(mask_hi)
    draw.rounded_rectangle(
        (0, 0, w * ss - 1, h * ss - 1),
        radius=radius * ss,
        fill=255,
    )
    mask = mask_hi.resize((w, h), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def build_icon_html() -> str:
    top_slats = "".join(
        f'<div class="slat" style="background:{slat_bg(c)}; height:{14 if i < 5 else 9}px; margin-bottom:{0 if i < 4 else (3 if i == 4 else 5)}px;"></div>'
        for i, c in enumerate(ICON_SLATS_TOP)
    )
    bot_slats = "".join(
        f'<div class="slat" style="background:{slat_bg(c)}; height:{9 if i == 0 else 14}px; margin-top:{5 if i == 0 else (3 if i == 1 else 0)}px;"></div>'
        for i, c in enumerate(ICON_SLATS_BOT)
    )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: 256px; height: 256px; overflow: hidden;
    background: linear-gradient(180deg, #1C363D 0%, #12262C 100%);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }}
  .root {{
    position: relative; width: 256px; height: 256px; overflow: hidden;
    background: #12262C;
    display: flex; flex-direction: column;
  }}
  .cord {{
    position: absolute; top: 0; bottom: 0; width: 2px; z-index: 6;
    background: rgba(255,255,255,0.52);
    box-shadow: 1.5px 0 0 rgba(0,0,0,0.22);
  }}
  .cord-l {{ left: 122px; }}
  .cord-r {{ right: 16px; }}
  .slats-top, .slats-bot {{
    position: relative; z-index: 4; display: flex; flex-direction: column;
  }}
  .slat {{ width: 100%; }}
  .opening {{
    position: relative; flex: 1; z-index: 2; overflow: hidden;
    background: linear-gradient(180deg, #B9DCE6 0%, #DCE8D8 52%, #FFF1D2 100%);
    box-shadow: inset 0 6px 14px rgba(16,36,44,0.18), inset 0 -5px 12px rgba(16,36,44,0.14);
  }}
  .sun-halo {{
    position: absolute; right: 20px; top: -18px; width: 132px; height: 132px; border-radius: 999px;
    background: radial-gradient(circle, rgba(255,255,255,0.96) 0%, rgba(255,233,176,0.58) 38%, rgba(255,233,176,0) 72%);
  }}
  .sun-disc {{
    position: absolute; right: 64px; top: 26px; width: 42px; height: 42px; border-radius: 999px;
    background: #FFFFFF;
    box-shadow: 0 0 22px rgba(255,233,176,0.9);
  }}
  .horizon {{
    position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 44px;
  }}
  .bridge-glyph {{
    position: absolute; left: 28px; top: 22px; z-index: 5;
    display: flex; align-items: center; gap: 10px;
  }}
  .rail {{
    width: 11px; height: 48px; border-radius: 999px;
    background: #10242C;
    box-shadow: 0 3px 10px rgba(16,36,44,0.22);
  }}
  .rail-sun {{
    background: #FFD27A;
    border: 2px solid #10242C;
  }}
  .connector {{
    display: flex; flex-direction: column; gap: 9px;
  }}
  .connector span {{
    display: block; width: 28px; height: 5px; border-radius: 999px;
    background: #10242C;
  }}
  .inner-ring {{
    position: absolute; inset: 0; z-index: 8; pointer-events: none;
    border: 1.5px solid rgba(255,255,255,0.16);
  }}
</style>
</head>
<body>
  <div class="root">
    <div class="cord cord-l"></div>
    <div class="cord cord-r"></div>
    <div class="slats-top">{top_slats}</div>
    <div class="opening">
      <div class="sun-halo"></div>
      <div class="sun-disc"></div>
      <div class="bridge-glyph">
        <div class="rail"></div>
        <div class="connector"><span></span><span></span></div>
        <div class="rail rail-sun"></div>
      </div>
      <svg class="horizon" viewBox="0 0 256 44" preserveAspectRatio="none">
        <path d="M0 30 Q44 10 92 24 T186 18 Q224 12 256 26 L256 44 L0 44 Z" fill="#89A9B5" opacity="0.65"/>
        <path d="M0 37 L28 37 L28 29 L46 29 L46 37 L74 37 L74 26 L88 26 L88 37 L138 37 L138 31 L162 31 L162 37 L206 37 L206 27 L232 27 L232 37 L256 37 L256 44 L0 44 Z" fill="#51717E" opacity="0.88"/>
      </svg>
    </div>
    <div class="slats-bot">{bot_slats}</div>
    <div class="inner-ring"></div>
  </div>
</body>
</html>"""


def ramp_strip_html() -> str:
    return "".join(
        f'<span style="flex:1;background:{slat_bg(c)};"></span>'
        for c in RAMP_32
    )


def shell_html(
    title: str,
    subtitle: str,
    badge_text: str,
    active_idx: int,
    icon_data_uri: str,
    body_html: str,
) -> str:
    nav_items = ["CLI Doctor", "Quota Hook", "MCP & Modes", "Release v0.2.2"]
    tabs = "".join(
        f'<span class="tab {"active" if i == active_idx else ""}">{label}</span>'
        for i, label in enumerate(nav_items)
    )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: 1200px; height: 750px; overflow: hidden;
    background: linear-gradient(180deg, #1C363D 0%, #12262C 100%);
    color: #F0F3EE;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "SF Pro Display", sans-serif;
    -webkit-font-smoothing: antialiased;
  }}
  .frame {{
    position: relative; width: 1200px; height: 750px;
    display: flex; flex-direction: column;
    border: 1px solid rgba(255,255,255,0.12);
    overflow: hidden;
  }}
  .ramp-top {{
    display: flex; height: 7px; width: 100%; flex-shrink: 0;
  }}
  .topbar {{
    display: flex; align-items: center; justify-content: space-between;
    padding: 20px 36px 16px;
    border-bottom: 0.5px solid rgba(255,255,255,0.14);
    background: rgba(18,38,44,0.62);
  }}
  .brand {{ display: flex; align-items: center; gap: 12px; }}
  .brand-icon {{
    width: 28px; height: 28px; border-radius: 7px;
    display: block; flex-shrink: 0;
  }}
  .brand-name {{ font-family: "Cascadia Mono", "Consolas", ui-monospace, monospace; font-size: 16px; font-weight: 700; color: #F0F3EE; }}
  .tabs {{
    display: flex; gap: 6px; padding: 4px; border-radius: 999px;
    background: rgba(8,22,25,0.42); border: 0.5px solid rgba(255,255,255,0.14);
  }}
  .tab {{
    padding: 7px 14px; border-radius: 999px; font-size: 13px; font-weight: 600; color: #A9BCBD;
  }}
  .tab.active {{ background: #FFD27A; color: #10242C; }}
  .pill-status {{
    padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 600;
    background: rgba(240,243,238,0.08); color: #A9BCBD;
    border: 0.5px solid rgba(255,255,255,0.16);
    font-family: "Cascadia Mono", "Consolas", ui-monospace, monospace;
  }}
  .hero-row {{
    padding: 26px 36px 18px;
    display: flex; align-items: flex-end; justify-content: space-between; gap: 24px;
  }}
  .h-title {{ font-size: 32px; font-weight: 700; letter-spacing: -0.02em; color: #F0F3EE; line-height: 1.15; }}
  .h-sub {{ margin-top: 6px; font-size: 15px; color: #A9BCBD; line-height: 1.4; }}
  .content {{
    flex: 1; padding: 0 36px 28px; display: flex; flex-direction: column; gap: 18px; min-height: 0;
  }}
  .panel {{
    background: #1B343B;
    border: 0.5px solid rgba(255,255,255,0.14);
    border-radius: 20px;
    padding: 20px 22px;
  }}
  .panel-recessed {{
    background: #0F2026;
    border: 0.5px solid rgba(255,255,255,0.14);
    border-radius: 20px;
    padding: 20px 22px;
  }}
  .panel-live {{
    box-shadow: 0 0 34px rgba(255,210,122,0.20);
    border-color: rgba(255,210,122,0.42);
  }}
  .panel-head {{
    display: flex; align-items: center; justify-content: space-between;
    padding-bottom: 12px; margin-bottom: 14px;
    border-bottom: 0.5px solid rgba(255,255,255,0.14);
    font-size: 13px; font-weight: 600; color: #A9BCBD;
    font-family: "Cascadia Mono", "Consolas", ui-monospace, monospace;
  }}
  .mono {{ font-family: "Cascadia Mono", "Consolas", ui-monospace, monospace; }}
  .sun {{ color: #FFD27A; }}
  .soft {{ color: #A9BCBD; }}
  .ink-pill {{
    display: inline-flex; align-items: center; padding: 5px 12px; border-radius: 999px;
    background: #FFD27A; color: #10242C; font-size: 12px; font-weight: 700;
  }}
  .soft-pill {{
    display: inline-flex; align-items: center; padding: 5px 12px; border-radius: 999px;
    background: rgba(240,243,238,0.10); color: #F0F3EE; font-size: 12px; font-weight: 600;
  }}
  .grid-2 {{ display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 18px; flex: 1; min-height: 0; }}
  .grid-eq {{ display: grid; grid-template-columns: 1fr 1fr; gap: 18px; flex: 1; min-height: 0; }}
  .kv-row {{
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 13px 0; border-bottom: 0.5px solid rgba(255,255,255,0.14); font-size: 14px;
  }}
  .kv-row:last-child {{ border-bottom: none; padding-bottom: 2px; }}
  .kv-k {{ color: #A9BCBD; }}
  .kv-v {{ color: #F0F3EE; font-weight: 600; text-align: right; }}
  pre.term {{
    font-family: "Cascadia Mono", "Consolas", ui-monospace, monospace;
    font-size: 13.5px; line-height: 1.62; color: #F0F3EE; white-space: pre-wrap;
  }}
  .prompt {{ color: #9CCBE3; font-weight: 700; }}
  .ok {{ color: #9CCBE3; font-weight: 600; }}
  .dim {{ color: #A9BCBD; }}
  .footer-bar {{
    padding: 12px 36px 16px;
    display: flex; justify-content: space-between; align-items: center;
    font-size: 12px; color: #A9BCBD;
    border-top: 0.5px solid rgba(255,255,255,0.14);
    font-family: "Cascadia Mono", "Consolas", ui-monospace, monospace;
  }}
  .big-num {{
    font-family: "Bahnschrift Condensed", "DIN Condensed", "Arial Narrow", sans-serif;
    font-size: 46px; font-weight: 600; line-height: 1.0; color: #F0F3EE;
    font-variant-numeric: tabular-nums;
  }}
  .louvre-bars {{
    display: flex; gap: 3px; height: 64px; align-items: stretch; margin-top: 14px;
    border-radius: 10px; overflow: hidden;
  }}
</style>
</head>
<body>
  <div class="frame">
    <div class="ramp-top">{ramp_strip_html()}</div>
    <header class="topbar">
      <div class="brand">
        <img class="brand-icon" src="{icon_data_uri}" alt="gemini-app-delegate-win icon" width="28" height="28">
        <span class="brand-name">gemini-app-delegate-win</span>
      </div>
      <div class="tabs">{tabs}</div>
      <span class="pill-status">{badge_text}</span>
    </header>
    <div class="hero-row">
      <div>
        <div class="h-title">{title}</div>
        <div class="h-sub">{subtitle}</div>
      </div>
      <div class="mono soft" style="font-size:13px;">v0.2.2 | MITNC-1.0 / MIT upstream</div>
    </div>
    <div class="content">{body_html}</div>
    <footer class="footer-bar">
      <span>github.com/eugmars825/gemini-app-delegate-win</span>
      <span>No OAuth extraction | No cookie scraping | Standard OS Accessibility</span>
    </footer>
  </div>
</body>
</html>"""


def shot_01_cli_doctor(icon_data_uri: str) -> str:
    body = """
    <div class="grid-2">
      <div class="panel-recessed">
        <div class="panel-head"><span>PowerShell | Windows Chat Mode (Example output)</span><span class="soft">Active session</span></div>
        <pre class="term"><span class="prompt">PS&gt;</span> gemini-app-delegate doctor
<span class="ok">[OK]</span> cua-driver       found in PATH (UIA ready)
<span class="ok">[OK]</span> target binary    %LOCALAPPDATA%\\Google\\Gemini\\Gemini.exe
<span class="ok">[OK]</span> mode detected    chat (Electron chat fallback)
<span class="ok">[OK]</span> dispatch lock    msvcrt.locking (dispatch.lock)

<span class="prompt">PS&gt;</span> gemini-app-delegate run --temp-chat --model carbon \\
      --context-file README.md \\
      --prompt "Audit architecture and propose minimal fixes"

<span class="dim">Example output:</span>
<span class="dim">inlined README.md (UTF-8 context / 48 KB max)</span>
<span class="dim">background-first UIA submit -&gt; waiting for response...</span>
<span class="dim">Copy button harvested lossless Markdown (sentinel verified)</span>
<span class="ok">done</span> job=example_run  output=.gemini-delegate/result.md</pre>
      </div>
      <div style="display:flex; flex-direction:column; gap:18px;">
        <div class="panel panel-live">
          <div class="panel-head"><span>Active job summary</span><span class="ink-pill">Chat Mode</span></div>
          <div class="big-num">48 KB</div>
          <div class="soft" style="margin-top:6px; font-size:14px;">UTF-8 context inline limit per dispatch (binaries skipped cleanly)</div>
          <div class="kv-row" style="margin-top:14px;"><span class="kv-k">App auto-launch</span><span class="kv-v">cua-driver launch_app</span></div>
          <div class="kv-row"><span class="kv-k">Focus policy</span><span class="kv-v">Background-first UIA</span></div>
          <div class="kv-row"><span class="kv-k">Result capture</span><span class="kv-v">Copy -&gt; result.md</span></div>
        </div>
        <div class="panel">
          <div class="panel-head"><span>Recent harvest flags</span><span class="soft">Sentinel tracking</span></div>
          <div class="kv-row"><span class="kv-k">Lock-free status</span><span class="kv-v mono">status --check-ui</span></div>
          <div class="kv-row"><span class="kv-k">Temporary chat</span><span class="kv-v mono">--temp-chat</span></div>
          <div class="kv-row"><span class="kv-k">Model hint</span><span class="kv-v mono">carbon | neon | hydrogen</span></div>
        </div>
      </div>
    </div>
    """
    return shell_html(
        "Windows Chat Mode CLI and Doctor",
        "Auto-launches Gemini.exe, checks UIA readiness, inlines UTF-8 context, and harvests Markdown via Copy.",
        "mode: chat",
        0,
        icon_data_uri,
        body,
    )


def shot_02_quota_fallback(icon_data_uri: str) -> str:
    bars = "".join(
        f'<span style="flex:1; background:{slat_bg(c)}; {"outline:2.2px solid #FFFFFF; outline-offset:-1px; border-radius:3px;" if i == 11 else ""}"></span>'
        for i, c in enumerate(RAMP_32)
    )
    body = f"""
    <div class="grid-2">
      <div class="panel panel-live">
        <div class="panel-head"><span>hooks/quota_fallback.py</span><span class="ink-pill">30 min active</span></div>
        <div style="display:flex; align-items:baseline; justify-content:space-between; gap:16px;">
          <div>
            <div class="big-num">0 quota</div>
            <div class="soft" style="margin-top:6px; font-size:14px;">Antigravity tokens spent during fallback window</div>
          </div>
          <span class="soft-pill mono">GEMINI_FALLBACK_MINUTES=30</span>
        </div>
        <div class="louvre-bars">{bars}</div>
        <div style="display:flex; justify-content:space-between; font-size:12px; color:#A9BCBD; margin-top:8px;" class="mono">
          <span>Stop: 429 RESOURCE_EXHAUSTED</span>
          <span>Window active</span>
          <span>Auto-expire</span>
        </div>
        <div class="kv-row" style="margin-top:14px;"><span class="kv-k">1. Stop hook detects</span><span class="kv-v mono">429 / MAX_TOKEN_BUDGET_EXCEEDED</span></div>
        <div class="kv-row"><span class="kv-k">2. Fallback dispatches</span><span class="kv-v">Failed prompt queued to Gemini.exe</span></div>
        <div class="kv-row"><span class="kv-k">3. PreInvocation routes</span><span class="kv-v">Inline Markdown reply before model call</span></div>
      </div>
      <div class="panel-recessed">
        <div class="panel-head"><span>Chat commands</span><span class="soft">hooks.json</span></div>
        <div class="kv-row"><span class="kv-k mono" style="color:#F0F3EE;">!gemini &lt;prompt&gt;</span><span class="kv-v">Route one prompt inline</span></div>
        <div class="kv-row"><span class="kv-k mono">!gemini-temp &lt;p&gt;</span><span class="kv-v">Use Temporary Chat</span></div>
        <div class="kv-row"><span class="kv-k mono">!gemini on [min]</span><span class="kv-v">Sticky fallback (30m)</span></div>
        <div class="kv-row"><span class="kv-k mono">!gemini status</span><span class="kv-v">Remaining time + job</span></div>
        <div class="kv-row"><span class="kv-k mono">!gemini-last</span><span class="kv-v">Fetch quota-hit reply</span></div>
        <div class="kv-row"><span class="kv-k mono">!anti [prompt]</span><span class="kv-v">Return to Antigravity</span></div>
      </div>
    </div>
    """
    return shell_html(
        "Antigravity Quota Fallback Hook",
        "Intercepts Stop 429 rate-limit errors and serves inline replies from your native Gemini desktop app.",
        "fallback: on",
        1,
        icon_data_uri,
        body,
    )


def shot_03_dual_mode_mcp(icon_data_uri: str) -> str:
    tools = [
        ("gemini_app_doctor", "Verify cua-driver and native app window"),
        ("gemini_app_folders", "List Connected Folders (macOS Task Mode)"),
        ("gemini_app_delegate", "Queue a prompt with optional context files"),
        ("gemini_app_status", "Poll job state without blocking locks"),
        ("gemini_app_wait", "Await sentinel completion with timeout"),
        ("gemini_app_read_result", "Read harvested Markdown from result.md"),
        ("gemini_app_jobs", "Inspect recent delegated jobs"),
    ]
    tool_rows = "".join(
        f'<div class="kv-row"><span class="kv-k mono" style="color:#F0F3EE;">{name}</span><span class="kv-v" style="font-weight:400; color:#A9BCBD;">{desc}</span></div>'
        for name, desc in tools
    )
    body = f"""
    <div class="grid-eq">
      <div class="panel-recessed">
        <div class="panel-head"><span>7 stdio MCP tools</span><span class="soft">mcp_config.json</span></div>
        {tool_rows}
      </div>
      <div style="display:flex; flex-direction:column; gap:18px;">
        <div class="panel panel-live">
          <div class="panel-head"><span>Windows Chat Mode</span><span class="ink-pill">Gemini.exe</span></div>
          <div class="kv-row"><span class="kv-k">Auto-detection</span><span class="kv-v">Falls back cleanly to chat</span></div>
          <div class="kv-row"><span class="kv-k">Context files</span><span class="kv-v">UTF-8 inline (48 KB cap)</span></div>
          <div class="kv-row"><span class="kv-k">File lock</span><span class="kv-v mono">msvcrt.locking</span></div>
        </div>
        <div class="panel">
          <div class="panel-head"><span>macOS Task Mode</span><span class="soft-pill">Gemini.app</span></div>
          <div class="kv-row"><span class="kv-k">Folders</span><span class="kv-v">Pre-authorized Connected Folders</span></div>
          <div class="kv-row"><span class="kv-k">Focus policy</span><span class="kv-v mono">delivery_mode="background"</span></div>
          <div class="kv-row"><span class="kv-k">File lock</span><span class="kv-v mono">fcntl.flock</span></div>
        </div>
      </div>
    </div>
    """
    return shell_html(
        "7 Stdio MCP Tools and Dual Mode",
        "Connect Antigravity, Codex, Cursor, or Claude Code to Gemini desktop with zero private API reverse engineering.",
        "stdio: JSON-RPC",
        2,
        icon_data_uri,
        body,
    )


def shot_04_release_install(icon_data_uri: str) -> str:
    body = """
    <div class="grid-2">
      <div class="panel-recessed panel-live">
        <div class="panel-head"><span>Verified release v0.2.2</span><span class="ink-pill">Latest</span></div>
        <div class="kv-row">
          <div><div class="mono" style="color:#F0F3EE; font-weight:600;">gemini-app-delegate-windows-v0.2.2.zip</div><div class="soft" style="font-size:12px;">All-in-one Windows bundle with install-windows.ps1</div></div>
          <span class="kv-v mono">41.4 KB</span>
        </div>
        <div class="kv-row">
          <div><div class="mono" style="color:#F0F3EE; font-weight:600;">gemini-app-delegate-macos-v0.2.2.tar.gz</div><div class="soft" style="font-size:12px;">macOS bundle with Task Mode and python3 hooks</div></div>
          <span class="kv-v mono">37.8 KB</span>
        </div>
        <div class="kv-row">
          <div><div class="mono" style="color:#F0F3EE; font-weight:600;">gemini_app_delegate-0.2.2-py3-none-any.whl</div><div class="soft" style="font-size:12px;">Cross-platform Python wheel (3.9+)</div></div>
          <span class="kv-v mono">32.5 KB</span>
        </div>
        <div class="kv-row">
          <div><div class="mono" style="color:#F0F3EE; font-weight:600;">SHA256SUMS.txt</div><div class="soft" style="font-size:12px;">Integrity checksums for all release artifacts</div></div>
          <span class="kv-v mono">verified</span>
        </div>
      </div>
      <div style="display:flex; flex-direction:column; gap:18px;">
        <div class="panel">
          <div class="panel-head"><span>Windows and macOS install</span><span class="soft">One command</span></div>
          <pre class="term"><span class="dim"># Windows PowerShell</span>
<span class="prompt">&gt;</span> .\\scripts\\install-windows.ps1

<span class="dim"># macOS (Apple Silicon / Intel)</span>
<span class="prompt">$</span> ./scripts/install-macos.sh --install-cua</pre>
        </div>
        <div class="panel">
          <div class="panel-head"><span>GitHub Packages (npm)</span><span class="soft">Python 3.9+</span></div>
          <pre class="term" style="font-size:12.5px;"><span class="prompt">$</span> npm install -g @eugmars825/gemini-app-delegate-win \\
    --registry=https://npm.pkg.github.com</pre>
        </div>
      </div>
    </div>
    """
    return shell_html(
        "Cross-Platform Install and Release v0.2.2",
        "Install via Windows PowerShell, macOS shell script, uv git install, Python wheel, or GitHub Packages npm.",
        "tag: v0.2.2",
        3,
        icon_data_uri,
        body,
    )


def verify_png(path: Path, expected_size: tuple[int, int]) -> None:
    img = Image.open(path)
    assert img.mode == "RGBA", f"{path.name}: expected RGBA, got {img.mode}"
    assert img.size == expected_size, f"{path.name}: expected {expected_size}, got {img.size}"
    w, h = img.size
    corners = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
    for cx, cy in corners:
        alpha = img.getpixel((cx, cy))[3]
        assert alpha == 0, f"{path.name}: corner ({cx},{cy}) not transparent (alpha={alpha})"
    print(f"OK {path.relative_to(REPO_ROOT)}  size={img.size}  mode={img.mode}  corners_alpha=0")


def main() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    SHOTS_DIR.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        icon_ctx = browser.new_context(viewport={"width": 256, "height": 256}, device_scale_factor=2)
        icon_page = icon_ctx.new_page()
        icon_page.set_content(build_icon_html(), wait_until="load")
        icon_page.wait_for_timeout(120)
        icon_bytes = icon_page.screenshot(omit_background=True)
        icon_img = apply_rounded_alpha(icon_bytes, radius=116, target_size=(512, 512))
        icon_path = ASSETS_DIR / "icon.png"
        icon_img.save(icon_path, "PNG")
        icon_ctx.close()

        icon_buf = io.BytesIO()
        icon_img.save(icon_buf, "PNG")
        icon_data_uri = "data:image/png;base64," + base64.b64encode(icon_buf.getvalue()).decode("ascii")

        shots = [
            ("01-cli-doctor.png", shot_01_cli_doctor(icon_data_uri)),
            ("02-quota-fallback.png", shot_02_quota_fallback(icon_data_uri)),
            ("03-dual-mode-mcp.png", shot_03_dual_mode_mcp(icon_data_uri)),
            ("04-release-install.png", shot_04_release_install(icon_data_uri)),
        ]

        shot_ctx = browser.new_context(viewport={"width": 1200, "height": 750}, device_scale_factor=1)
        shot_page = shot_ctx.new_page()
        for name, html in shots:
            shot_page.set_content(html, wait_until="load")
            shot_page.wait_for_timeout(120)
            raw = shot_page.screenshot(omit_background=True)
            rounded = apply_rounded_alpha(raw, radius=28, target_size=(1200, 750))
            out_path = SHOTS_DIR / name
            rounded.save(out_path, "PNG")
        shot_ctx.close()
        browser.close()

    verify_png(ASSETS_DIR / "icon.png", (512, 512))
    for name, _ in shots:
        verify_png(SHOTS_DIR / name, (1200, 750))


if __name__ == "__main__":
    main()
