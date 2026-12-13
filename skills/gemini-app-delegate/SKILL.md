---
name: gemini-app-delegate
description: >-
  Delegate heavy research, long-form docs/copywriting, comparisons, and scoped
  analysis from any AI coding agent (Antigravity, Claude Code, Codex, Cursor,
  OpenCode) to the native Gemini desktop app (Windows Gemini.exe Chat/Task
  dual-mode & macOS Gemini.app Task Mode) using your separate Gemini quota via
  cua-driver UI automation.
---

# Gemini Desktop Delegation (`gemini-app-delegate`)

Offload suitable work to your native Google Gemini desktop app (**Windows `%LOCALAPPDATA%\Google\Gemini\Gemini.exe`** or **macOS `/Applications/Gemini.app`**), which uses your **separate Gemini App quota** instead of your coding agent's primary quota.

## 1. Execution Modes (Automatic Dual-Mode)

- **Task Mode (`task`)** — Used automatically on builds with **Task Mode + Connected Folders** (macOS `Gemini.app` and future Windows builds that expose it): attaches the narrowest pre-authorized folder and lets Gemini read/write local files directly into `result.md`.
- **Chat Mode (`chat`)** — Used automatically when Task Mode is unavailable (current Windows `Gemini.exe` builds):
  - Inline-embeds UTF-8 text `--context-file` inputs cleanly into the prompt (up to 48 KB budget; skips binaries with a warning).
  - Drives `Gemini.exe` via `cua-driver` (`background` first, escalating only UI-blocked Chromium text/clipboard steps to scoped `foreground` unless `--strict-background` is passed).
  - Extracts the completed Markdown answer via the **Copy** button -> clipboard (falling back to filtered UIA text) and saves `result.md` locally with sentinel tracking.

## 2. When to Delegate vs. Keep on Host Agent

| Delegate to Gemini App (Separate Quota) | Keep on Host Agent |
| :--- | :--- |
| Deep web research, multi-source comparisons, synthesis, Google Workspace context | Multi-file workspace refactoring, interactive debugging, git commits/PRs |
| Long-form PRDs, specs, docs, copywriting, i18n, release notes | Running builds, test suites, Playwright browser automation on local/logged-in apps |
| Reviewing/auditing passed `--context-file` code or logs (or Connected Folders on Task Mode builds) | Package installs, system daemons, authenticated local CLI workflows |

**Hybrid split pattern**:
1. Host agent prepares context files (or chooses a `--workdir`).
2. Host delegates analysis/drafting via `gemini-app-delegate run ...`.
3. Host reads `result.md` and verifies, edits, tests, and commits locally.

## 3. CLI Usage (Windows PowerShell & POSIX Shell)

```powershell
# Check cua-driver, Gemini desktop window, and supported modes
gemini-app-delegate doctor

# Auto dual-mode research (Windows Chat Mode / macOS Task Mode) in Temporary Chat
gemini-app-delegate run --temp-chat --prompt "Compare SQLite WAL vs DuckDB for local analytics with citations"

# Pass local UTF-8 context files (auto-inlined in Chat Mode, mounted in Task Mode)
gemini-app-delegate run `
  --workdir D:\projects\my-app `
  --context-file D:\projects\my-app\README.md `
  --prompt "Audit the architecture and propose a minimal refactor plan" `
  --no-wait

# Pick a specific model hint in Chat Mode (e.g. carbon, neon, hydrogen, auto)
gemini-app-delegate run --mode chat --model carbon --temp-chat --prompt "Design a zero-copy parser API"

# Strict background mode (refuse foreground focus swaps if Electron blocks background input)
gemini-app-delegate run --strict-background --prompt "Hello"

# Check status, wait, harvest/read results
gemini-app-delegate status <job_id> --check-ui
gemini-app-delegate wait <job_id> --timeout 600
gemini-app-delegate read <job_id>
gemini-app-delegate jobs
```

## 4. MCP Tools (`gemini-app-delegate --mcp`)
- `gemini_app_doctor` — verify `cua-driver`, `Gemini.exe` / `Gemini.app` window, and supported modes
- `gemini_app_folders` — list pre-authorized Connected Folders (Task Mode builds)
- `gemini_app_delegate` — dispatch a job (`mode`: `auto|task|chat`, `temp_chat`, `model`, `strict_background`, `auto_launch`, `wait`)
- `gemini_app_status` / `gemini_app_wait` / `gemini_app_read_result` / `gemini_app_jobs`

## 5. Automatic Quota Fallback Hooks (Antigravity Plugin)
When installed as an Antigravity plugin with `hooks.json` (`Stop` + `PreInvocation`):
- **Auto-switch on quota errors**: If a turn ends with a quota / rate-limit / `429` / `MAX_TOKEN_BUDGET_EXCEEDED` error, `Stop` automatically activates fallback mode (default 30 min, configurable via `GEMINI_FALLBACK_MINUTES`) and dispatches the failed prompt to `Gemini.exe`.
- **Chat prefix controls**:
  - `!gemini <prompt>` — one-shot delegation to `Gemini.exe` rendered inline in Antigravity chat (0 Antigravity quota).
  - `!gemini-temp <prompt>` — same, inside a Temporary Chat.
  - `!gemini on [minutes]` — manually enable sticky fallback mode.
  - `!gemini status` — view remaining fallback time and any pending auto-dispatched job.
  - `!gemini-last` — fetch the reply auto-dispatched when the quota error occurred.
  - `!anti` (or `!anti <prompt>`) — disable fallback mode and return control to Antigravity.

## 6. Safety Guardrails
- **Background-first UIA**: Every click/key starts with `delivery_mode="background"`, escalating only `background_unavailable` Electron renderer actions to scoped `foreground` (with clipboard backup/restore), or failing cleanly under `--strict-background`.
- **Chat Isolation Guard**: Checks active conversation URL ID before harvesting in Chat Mode so an unrelated open tab is never mistakenly saved.
- **Git cleanliness**: `.gemini-handoff/` is added only to `.git/info/exclude`, never tracked `.gitignore`.
- **Single-user official app bridge**: Uses official `cua-driver` UI Automation + local files only; never extracts OAuth tokens, scrapes cookies, or bypasses auth/CAPTCHAs.
