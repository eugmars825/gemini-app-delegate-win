<p align="center"><img src="assets/icon.png" alt="gemini-app-delegate-win app icon" width="108" /></p>

<h1 align="center">gemini-app-delegate-win</h1>

<p align="center">
  Automate the native <strong>Windows <code>Gemini.exe</code></strong> and <strong>macOS <code>Gemini.app</code></strong> desktop apps as a local CLI, stdio MCP server, and Antigravity quota-fallback worker.
</p>

<p align="center">
  <a href="https://eugmars825.github.io/gemini-app-delegate-win/"><strong>Live Website</strong></a>
  ·
  <a href="https://github.com/eugmars825/gemini-app-delegate-win/releases/tag/v0.2.2"><strong>Download Release v0.2.2</strong></a>
  ·
  <a href="DESIGN.md"><strong>Design System</strong></a>
  ·
  <a href="https://github.com/eugmars825/gemini-app-delegate-win/blob/main/docs/README.zh-CN.md"><strong>简体中文</strong></a>
</p>

Turn the native **Google Gemini desktop app** — **Windows `Gemini.exe` (Chat/Task dual-mode)** and **macOS `Gemini.app` (Task Mode + Connected Folders)** — into an automated **CLI + Stdio MCP Server + Agent Skill** worker for **Antigravity, Claude Code, Codex, Cursor, OpenCode**, or any shell script.

*(Windows port & Antigravity quota-fallback hooks built on top of [`monkey-sking/gemini-app-delegate`](https://github.com/monkey-sking/gemini-app-delegate).)*

No OAuth token extraction. No cookie scraping. No private API reverse engineering. Just standard OS Accessibility / UI Automation (`cua-driver`) + local handoff files through your own official Gemini desktop app.

---

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/01-cli-doctor.png" alt="CLI doctor and active job session example" width="100%" />
      <br /><sub><strong>CLI Doctor and Job Dispatch</strong><br /><em>Environment checks, active job summary, and example harvest flags.</em></sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/02-quota-fallback.png" alt="Antigravity quota fallback commands and window" width="100%" />
      <br /><sub><strong>Antigravity Quota Fallback</strong><br /><em>Inline chat commands and automatic fallback routing on quota limits.</em></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/03-dual-mode-mcp.png" alt="Dual-mode comparison and 7 stdio MCP tools" width="100%" />
      <br /><sub><strong>Dual-Mode and Stdio MCP</strong><br /><em>Windows Chat Mode, macOS Task Mode, and 7 exposed MCP tools.</em></sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/04-release-install.png" alt="Release v0.2.2 and cross-platform install options" width="100%" />
      <br /><sub><strong>Release v0.2.2 and Install</strong><br /><em>Windows and macOS install paths, GitHub Packages, and sentinel tracking.</em></sub>
    </td>
  </tr>
</table>

---

## Why?

If you subscribe to **Google AI Pro / Ultra**, your **Gemini App** quota is **separate** from coding-agent quotas (Antigravity, Claude Code, Codex, etc.).

- **On Windows (`%LOCALAPPDATA%\Google\Gemini\Gemini.exe`)**: Official Windows builds currently ship the Electron chat interface without macOS's Task Mode / Connected Folders yet. `gemini-app-delegate` automatically runs in **Chat Mode**: it auto-launches `Gemini.exe` if needed, opens a fresh conversation (optionally Temporary Chat or a chosen model mode), embeds UTF-8 `--context-file` contents safely into the prompt, waits for generation to finish, and harvests the lossless Markdown answer via the **Copy** button (with filtered UIA fallback) into `result.md` with sentinel tracking. If a future Windows build adds Task Mode + Connected Folders, `gemini-app-delegate` detects and uses it automatically.
- **On macOS (`/Applications/Gemini.app`)**: Uses **Task Mode + Connected Folders** with least-privilege folder mounting and `delivery_mode="background"` across macOS Spaces.

---

## Dual-Mode Comparison

| Feature / Flag | Windows `Gemini.exe` (Chat Mode fallback) | macOS / Task Mode (`Task` + `Folders`) |
| :--- | :---: | :---: |
| Auto-detection (`--mode auto`) | ✅ Falls back cleanly to `chat` | ✅ Uses `task` + Connected Folders |
| Auto-launch desktop app if closed | ✅ `cua-driver launch_app` (`--no-auto-launch` to disable) | ✅ Same |
| `--context-file` handling | ✅ Inlines UTF-8 files (up to 48 KB total; skips binaries) | ✅ Passed via file references inside mounted folders |
| Temporary chat / model hint | ✅ `--temp-chat`, `--model carbon\|neon\|hydrogen\|auto` | — |
| Focus policy | Background-first UIA; escalates Chromium text/copy steps to scoped `foreground` (`--strict-background` disables) | 100% `delivery_mode="background"` |
| Result capture | Clicks **Copy** -> clipboard (UIA text fallback) -> `result.md` | Written by Gemini directly to `result.md` |
| Cross-process locking | `msvcrt.locking` (`dispatch.lock`) | `fcntl.flock` (`dispatch.lock`) |

---

## Prerequisites

### Windows 10 / 11
1. Native **Google Gemini** desktop app installed (`%LOCALAPPDATA%\Google\Gemini\Gemini.exe`) and signed in.
2. [`cua-driver`](https://github.com/trycua/cua) installed (via `uv tool install cua-driver` or `irm https://cua.ai/driver/install.ps1 | iex`).

### macOS 15+ (Apple Silicon)
1. Native `/Applications/Gemini.app` installed and signed in with Task Mode + at least one pre-authorized Connected Folder.
2. `cua-driver` installed (`brew install --cask cuadriver`) with Accessibility permission (`cua-driver permissions grant`).

---

## Installation

### macOS (Apple Silicon / Intel)

```bash
# Option A: Download & run the all-in-one macOS Release bundle (includes Task Mode + python3 hooks)
tar -xzf gemini-app-delegate-macos-v0.2.2.tar.gz
cd gemini-app-delegate-macos-v0.2.2
./scripts/install-macos.sh --install-cua

# Option B: Direct install via uv + GitHub clone
brew install --cask cuadriver
cua-driver permissions grant
uv tool install git+https://github.com/eugmars825/gemini-app-delegate-win.git
```

### Windows 10 / 11

```powershell
# Option A: Download & run the all-in-one Windows Release bundle
.\scripts\install-windows.ps1

# Option B: Direct install via uv
uv tool install git+https://github.com/eugmars825/gemini-app-delegate-win.git
```

### GitHub Packages (npm, Windows & macOS)

Requires Python 3.9+ on `PATH`:

```bash
npm install -g @eugmars825/gemini-app-delegate-win --registry=https://npm.pkg.github.com
```

### Release Archives (Direct Downloads)
Download platform bundles, Antigravity plugin zips (`macos` / `windows`), or Python `.whl` / `.tar.gz` directly from:
https://github.com/eugmars825/gemini-app-delegate-win/releases

### Verify Setup

```bash
gemini-app-delegate --version
gemini-app-delegate doctor
```

---

## CLI Quick Start (Windows PowerShell)

```powershell
# 1. Verify cua-driver + Gemini.exe window
gemini-app-delegate doctor

# 2. Quick Temporary Chat smoke test
gemini-app-delegate run --temp-chat --prompt "Summarize key differences between DuckDB and SQLite WAL"

# 3. Audit local context files inside a project directory (git-clean .git/info/exclude)
gemini-app-delegate run `
  --workdir D:\projects\my-app `
  --context-file D:\projects\my-app\README.md `
  --prompt "Audit the architecture and propose a minimal refactor plan" `
  --no-wait

# 4. Select a specific model hint and keep output as JSON
gemini-app-delegate run --mode chat --model carbon --temp-chat --prompt "Review this API design"

# 5. Check status, wait, or read harvested Markdown (lock-free read)
gemini-app-delegate status <job_id> --check-ui
gemini-app-delegate wait <job_id> --timeout 600
gemini-app-delegate read <job_id>
gemini-app-delegate jobs
```

---

## MCP Integration (Antigravity / Claude Code / Codex / Cursor)

`gemini-app-delegate --mcp` exposes 7 stdio JSON-RPC tools:
`gemini_app_doctor`, `gemini_app_folders`, `gemini_app_delegate`, `gemini_app_status`, `gemini_app_wait`, `gemini_app_read_result`, and `gemini_app_jobs`.

```json
{
  "mcpServers": {
    "gemini-app-delegate": {
      "command": "gemini-app-delegate",
      "args": ["--mcp"]
    }
  }
}
```

Or use the bundled Antigravity plugin (`plugin.json`, `mcp_config.json`, `hooks.json`, `skills/gemini-app-delegate/SKILL.md`).

---

## Automatic Quota Fallback Hook (Antigravity Plugin)

When installed as an Antigravity plugin with `hooks.json`, `hooks/quota_fallback.py` monitors `Stop` and `PreInvocation`:

1. **Auto-Fallback on Quota Hit**: If an Antigravity turn stops with a quota / rate-limit / `429` / `RESOURCE_EXHAUSTED` / `MAX_TOKEN_BUDGET_EXCEEDED` error, `Stop` activates a 30-minute fallback window (`GEMINI_FALLBACK_MINUTES`) and queues your failed prompt to `Gemini.exe`.
2. **Inline Chat Answers**: While fallback is active (or whenever you prefix a prompt with `!gemini `), `PreInvocation` routes the message straight to `Gemini.exe`, renders the Markdown reply inline inside Antigravity chat, and terminates the turn before hitting Antigravity's model (0 Antigravity quota spent).

| Chat Command | Behavior |
| :--- | :--- |
| `!gemini <prompt>` | Send one prompt to `Gemini.exe` and display reply inline |
| `!gemini-temp <prompt>` | Send one prompt in Temporary Chat and display reply inline |
| `!gemini on [minutes]` | Manually turn on sticky fallback mode (default 30 min) |
| `!gemini status` | Check remaining fallback time and pending auto-dispatched job |
| `!gemini-last` | Fetch the reply from the turn that first hit the quota limit |
| `!anti` / `!anti <prompt>` | Turn off fallback mode and switch back to Antigravity |

## Design System (DESIGN.md)

The documentation site and generated media follow the **Jalousie Gloam** design system documented in [`DESIGN.md`](DESIGN.md) and published on the [Live Website](https://eugmars825.github.io/gemini-app-delegate-win/).

- **Palette (dark default)**: Wall gradient `#1C363D -> #12262C`, primary text `#F0F3EE`, soft text `#A9BCBD`, Sun accent `#FFD27A` (reserved for active state and primary actions), and Ink `#10242C` on light surfaces and Sun controls. A Daylight Blind light mode is also provided on the website using Frame `#E9EDE9`, Sill `#CBD3CF`, Haze `#FFF1D2`, and Ink `#10242C`.
- **Rounded asset geometry**: Product media bakes 4x supersampled transparent RGBA rounded corners directly into the PNGs (`assets/icon.png` at 512x512, `r=116`; `assets/screenshots/*.png` at 1200x750, `r=28`), paired with matching CSS radii (`10px`, `20px`, `24px`, and `28px`) on the website so frames display cleanly on both light and dark themes. Inner louvre slats remain square (`0px`).

## License

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

Licensed under the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE): MIT-style terms for everyone except Anthropic, PBC and its affiliates, crawlers, and training/evaluation pipelines. MITNC-1.0 is source-available, not OSI Open Source.

This project is a Windows/macOS port of [monkey-sking/gemini-app-delegate](https://github.com/monkey-sking/gemini-app-delegate) by monkey-sking; the original code remains available under the MIT License — see [LICENSE-MIT](LICENSE-MIT). The MITNC-1.0 terms above govern eugmars825's port and additions and distribution of this combined work; they do not revoke the MIT rights granted by monkey-sking in the original code.
