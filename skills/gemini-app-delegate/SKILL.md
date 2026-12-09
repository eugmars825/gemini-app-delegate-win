---
name: gemini-app-delegate
description: >-
  Delegate heavy research, long-form docs/copywriting, offline Python/Swift/Node
  batch work, image rendering, and scoped repo drafts from any AI coding agent
  (Claude Code, Codex, Antigravity, Cursor, OpenCode) to macOS native Gemini.app
  (Task Mode, independent Gemini App quota). Runs in the background via
  cua-driver Accessibility without stealing focus or switching Spaces.
---

# Gemini.app Task Mode Delegation (`gemini-app-delegate`)

Offload suitable work to `/Applications/Gemini.app` (**Task Mode + Connected Folders**), which uses the **separate Gemini App quota** instead of your coding agent's primary quota.

## 1. When to Delegate vs. Keep on Host Agent

| Delegate to `Gemini.app` (Separate Quota) | Keep on Host Agent (Sandboxed in Gemini.app) |
| :--- | :--- |
| Deep web research (`google:search` / `google:browse`, approval-free), YouTube transcripts, Google Workspace | Logged-in browser automation (Playwright/Chrome/Ego on authenticated dashboards) |
| Long-form PRDs, docs, copywriting, i18n, codebase audits & design drafts | Full `xcodebuild`, iOS Simulator verification, signing, App Store / release pipelines |
| Offline `python3` / `swift` / `git` / Homebrew `node` batch scripts, SVG/PNG rendering | Unattended terminal networking (`curl`, `git push`, `pip`/`npm install` prompt UI approval) |
| Parallel sub-research fan-out inside authorized local folders | Host private CLIs, system daemons, git commits & PR merges |

**Hybrid split pattern**:
1. Host agent gathers live web data or git/build context and writes it inside `<workdir>`.
2. Host delegates deep analysis, drafting, image generation, or scoped file edits via `gemini-app-delegate`.
3. Host reads `result.md` and runs compile/test/verification/git commit locally.

## 2. CLI Usage (Works from Any Shell or Agent)

```bash
# Check setup & pre-authorized Connected Folders
gemini-app-delegate doctor
gemini-app-delegate folders --workdir ~/projects/my-app

# Read-only analysis inside a project folder (auto-mounts narrowest folder, updates .git/info/exclude)
gemini-app-delegate run \
  --workdir ~/projects/my-app \
  --context-file ~/projects/my-app/README.md \
  --prompt "Audit the architecture and write concrete refactoring recommendations" \
  --no-wait

# Scoped direct edits inside a project folder
gemini-app-delegate run \
  --workdir ~/projects/my-app \
  --direct \
  --prompt "Update copy in src/views/ according to docs/copy-spec.md and list changed files" \
  --no-wait

# Standalone research (uses default handoff folder automatically)
gemini-app-delegate run \
  --prompt "Research top 5 local-first sync engines in 2026 with primary URLs" \
  --no-wait

# Multi-folder task (project repo + Downloads)
gemini-app-delegate run \
  --workdir ~/projects/my-app \
  --folder ~/Downloads \
  --prompt "Analyze ~/Downloads/metrics.csv and generate charts into ~/Downloads/charts/" \
  --no-wait

# Poll / wait / read results (lock-free; safe for parallel jobs across agents)
gemini-app-delegate status <job_id> --check-ui
gemini-app-delegate wait <job_id> --timeout 600
gemini-app-delegate read <job_id>
gemini-app-delegate jobs
```

## 3. MCP Tools (`gemini-app-delegate --mcp`)
- `gemini_app_doctor` — verify `cua-driver`, `Gemini.app` window, and folder cache
- `gemini_app_folders` — list pre-authorized Connected Folders & match a `workdir`
- `gemini_app_delegate` — dispatch a background Task Mode job (`wait: false` by default)
- `gemini_app_status` / `gemini_app_wait` / `gemini_app_read_result` / `gemini_app_jobs`

## 4. Safety Guardrails
- **Least-privilege mounting**: Always mounts the deepest pre-authorized folder containing `--workdir`. Refuses mounting `~` unless `--allow-home` is explicitly passed.
- **Git cleanliness**: `.gemini-handoff/` is added only to `.git/info/exclude`, never tracked `.gitignore`.
- **No focus stealing**: Uses background Accessibility actions only (`delivery_mode="background"`) with a short-lived `flock` during the ~6s dispatch window.
