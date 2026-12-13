#!/usr/bin/env python3
"""
Antigravity lifecycle hook (`Stop` + `PreInvocation`) providing automatic and
manual quota fallback from Antigravity to native Gemini desktop (`gemini-app-delegate`).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, Optional

DEFAULT_FALLBACK_MINUTES = 30.0
QUOTA_ERROR_RE = re.compile(
    r"(quota|rate[ _-]?limit|too many requests|\b429\b|resource[ _-]?exhausted|"
    r"limit reached|usage limit|capacity|overloaded|try again later)",
    re.IGNORECASE,
)

_SENTINEL_LINE_RE = re.compile(r"\n*<!-- GEMINI_DELEGATE_DONE:[^>]+ -->\s*$")


def _configure_utf8_stdio() -> None:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        reconf = getattr(stream, "reconfigure", None)
        if callable(reconf):
            try:
                reconf(encoding="utf-8", errors="replace")
            except Exception:
                pass


def _state_file_path() -> Path:
    plugin_data = os.environ.get("PLUGIN_DATA")
    if plugin_data:
        return Path(plugin_data) / "quota_fallback_state.json"
    return Path.home() / ".cache" / "gemini-app-delegate" / "quota_fallback_state.json"


def _resolve_cli_bin() -> str:
    explicit = os.environ.get("GEMINI_APP_DELEGATE_BIN")
    if explicit:
        return explicit
    on_path = shutil.which("gemini-app-delegate")
    if on_path:
        return on_path
    exe_name = "gemini-app-delegate.exe" if sys.platform == "win32" else "gemini-app-delegate"
    candidates = [Path.home() / ".local" / "bin" / exe_name]
    if sys.platform != "win32":
        candidates.extend(
            [
                Path("/opt/homebrew/bin/gemini-app-delegate"),
                Path("/usr/local/bin/gemini-app-delegate"),
            ]
        )
    for cand in candidates:
        if cand.is_file():
            return str(cand)
    return "gemini-app-delegate"


def _load_state() -> Dict[str, Any]:
    path = _state_file_path()
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _save_state(state: Dict[str, Any]) -> None:
    path = _state_file_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def _inline_reply(markdown: str) -> Dict[str, Any]:
    return {
        "injectSteps": [
            {
                "systemMessage": {
                    "systemMessage": "",
                    "metadata": {"user_markdown": markdown},
                }
            }
        ],
        "terminationBehavior": "terminate",
    }


def _emit_json(obj: Dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def is_quota_error(termination_reason: str, error_text: str) -> bool:
    reason = (termination_reason or "").strip().upper()
    if reason == "MAX_TOKEN_BUDGET_EXCEEDED":
        return True
    if reason == "ERROR" and error_text:
        return bool(QUOTA_ERROR_RE.search(error_text))
    return False


def _default_minutes() -> float:
    raw = os.environ.get("GEMINI_FALLBACK_MINUTES", str(DEFAULT_FALLBACK_MINUTES))
    try:
        val = float(raw)
        return val if val > 0 else DEFAULT_FALLBACK_MINUTES
    except ValueError:
        return DEFAULT_FALLBACK_MINUTES


def _commands_help() -> str:
    return (
        "- `!gemini <prompt>` — send one prompt to `Gemini.exe` and show reply inline\n"
        "- `!gemini-temp <prompt>` — same, inside a Temporary Chat\n"
        "- `!gemini on [minutes]` — enable sticky fallback mode (default 30 min)\n"
        "- `!gemini status` — check fallback status & pending auto-dispatched job\n"
        "- `!gemini-last` — fetch the auto-dispatched result from the last quota hit\n"
        "- `!anti` (or `!anti <prompt>`) — switch back to Antigravity"
    )


def _format_status(state: Dict[str, Any]) -> str:
    now = time.time()
    active_until = float(state.get("active_until") or 0.0)
    active = active_until > now
    lines = ["### Gemini.exe Fallback Status"]
    if active:
        rem_min = max(1, round((active_until - now) / 60.0))
        lines.append(f"- **Mode**: Active (~{rem_min} min remaining)")
    else:
        lines.append("- **Mode**: Inactive (Antigravity handles prompts normally)")
    if state.get("pending_job_id"):
        lines.append(f"- **Pending Auto Job**: `{state['pending_job_id']}` (send `!gemini-last` to fetch)")
    if state.get("last_error"):
        lines.append(f"- **Last Trigger Error**: `{str(state['last_error'])[:180]}`")
    lines.append("\n**Quick Commands**\n" + _commands_help())
    return "\n".join(lines)


def _strip_sentinel(text: str) -> str:
    return _SENTINEL_LINE_RE.sub("", text).rstrip()


def _run_delegate_sync(prompt: str, *, temp_chat: bool = False, cwd: Optional[str] = None) -> str:
    cli = _resolve_cli_bin()
    cmd = [
        cli,
        "run",
        "--mode",
        "auto",
        "--caller",
        "antigravity-fallback",
        "--timeout",
        "150",
        "--prompt",
        prompt,
    ]
    if temp_chat:
        cmd.append("--temp-chat")
    if cwd and Path(cwd).is_dir():
        cmd.extend(["--workdir", cwd])

    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=165,
        )
    except Exception as exc:
        return (
            f"### Gemini.exe Fallback Failed\n\n"
            f"Could not execute `{cli}`: `{exc}`\n\n"
            f"Run manually in PowerShell:\n```powershell\ngemini-app-delegate doctor\n```"
        )

    out = (proc.stdout or "").strip()
    err = (proc.stderr or "").strip()
    if proc.returncode != 0:
        detail = err or out or f"exit code {proc.returncode}"
        return (
            f"### Gemini.exe Fallback Error\n\n"
            f"```text\n{detail[:1500]}\n```\n\n"
            f"Check setup in PowerShell (`gemini-app-delegate doctor`) or switch back with `!anti`."
        )

    meta: Dict[str, Any] = {}
    if out:
        try:
            parsed = json.loads(out)
            if isinstance(parsed, dict):
                meta = parsed
        except json.JSONDecodeError:
            meta = {}

    job_id = str(meta.get("job_id") or "")
    body = ""
    if job_id:
        rd = subprocess.run(
            [cli, "read", job_id],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=20,
        )
        if rd.returncode == 0 and rd.stdout.strip():
            body = _strip_sentinel(rd.stdout)

    if not body and meta.get("result_file"):
        rf = Path(str(meta["result_file"]))
        if rf.is_file():
            body = _strip_sentinel(rf.read_text(encoding="utf-8", errors="replace"))

    if not body:
        body = str(meta.get("preview") or out or "(Empty response)")

    mode_label = "Temporary Chat" if temp_chat else "Gemini.exe"
    job_note = f" · job `{job_id}`" if job_id else ""
    header = f"> **Gemini.exe Fallback** ({mode_label}{job_note}) · type `!anti` to return to Antigravity"
    return f"{header}\n\n{body}"


def _fetch_last_job(state: Dict[str, Any]) -> str:
    job_id = str(state.get("pending_job_id") or "").strip()
    if not job_id:
        return "No pending auto-dispatched `Gemini.exe` job found.\n\n" + _format_status(state)

    cli = _resolve_cli_bin()
    wt = subprocess.run(
        [cli, "wait", job_id, "--timeout", "120"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=135,
    )
    if wt.returncode != 0:
        detail = (wt.stderr or wt.stdout or f"exit code {wt.returncode}").strip()
        return (
            f"### Auto-Dispatched Job `{job_id}` Still Pending or Failed\n\n"
            f"```text\n{detail[:1200]}\n```\n\n"
            f"Check in PowerShell: `gemini-app-delegate status {job_id}`"
        )

    rd = subprocess.run(
        [cli, "read", job_id],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=20,
    )
    body = _strip_sentinel(rd.stdout) if rd.returncode == 0 else ""
    if not body and state.get("pending_result_file"):
        rf = Path(str(state["pending_result_file"]))
        if rf.is_file():
            body = _strip_sentinel(rf.read_text(encoding="utf-8", errors="replace"))

    state.pop("pending_job_id", None)
    state.pop("pending_result_file", None)
    state.pop("pending_prompt_preview", None)
    _save_state(state)

    header = f"> **Gemini.exe Auto-Recovered Reply** · job `{job_id}` · type `!anti` to return to Antigravity"
    return f"{header}\n\n{body or '(Empty response)'}"


def handle_stop(payload: Dict[str, Any]) -> Dict[str, Any]:
    reason = str(payload.get("terminationReason") or "")
    error_text = str(payload.get("error") or "")
    if not is_quota_error(reason, error_text):
        return {}

    now = time.time()
    state = _load_state()
    minutes = _default_minutes()
    state["active_until"] = now + minutes * 60.0
    state["triggered_at"] = now
    state["last_error"] = (error_text or reason)[:300]

    conv_id = str(payload.get("conversationId") or "")
    prompt = str(payload.get("lastUserInput") or "").strip()
    cwd = str(payload.get("cwd") or "").strip() or None
    low = prompt.lower()

    if prompt and not (low.startswith("!anti") or low.startswith("!gemini")):
        same_recent = (
            state.get("last_stop_conv_id") == conv_id
            and state.get("last_stop_prompt") == prompt
            and (now - float(state.get("last_stop_ts") or 0.0)) < 60.0
        )
        if not same_recent:
            cli = _resolve_cli_bin()
            cmd = [
                cli,
                "run",
                "--no-wait",
                "--caller",
                "antigravity-fallback",
                "--prompt",
                prompt,
            ]
            if cwd and Path(cwd).is_dir():
                cmd.extend(["--workdir", cwd])
            try:
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=35,
                )
                state["last_stop_conv_id"] = conv_id
                state["last_stop_prompt"] = prompt
                state["last_stop_ts"] = now
                if proc.returncode == 0 and proc.stdout.strip():
                    meta = json.loads(proc.stdout.strip())
                    if isinstance(meta, dict) and meta.get("job_id"):
                        state["pending_job_id"] = meta["job_id"]
                        state["pending_result_file"] = meta.get("result_file")
                        state["pending_prompt_preview"] = prompt[:160]
            except Exception as exc:
                print(f"[quota_fallback] auto-dispatch failed: {exc}", file=sys.stderr)

    _save_state(state)
    return {}


def handle_pre_invocation(payload: Dict[str, Any]) -> Dict[str, Any]:
    if int(payload.get("invocationNum") or 0) != 0:
        return {}

    prompt = str(payload.get("lastUserInput") or "").strip()
    cwd = str(payload.get("cwd") or "").strip() or None
    state = _load_state()
    now = time.time()

    if re.fullmatch(r"!(?:anti(?:\s+off)?|gemini\s+off)", prompt, re.IGNORECASE):
        state.pop("active_until", None)
        _save_state(state)
        return _inline_reply("Switched back to **Antigravity** (`Gemini.exe` fallback disabled).")

    m_anti_prompt = re.match(r"^!anti\s+([\s\S]+)$", prompt, re.IGNORECASE)
    if m_anti_prompt:
        state.pop("active_until", None)
        _save_state(state)
        return {}

    m_on = re.fullmatch(r"!gemini\s+on(?:\s+(\d+(?:\.\d+)?))?", prompt, re.IGNORECASE)
    if m_on:
        minutes = float(m_on.group(1)) if m_on.group(1) else _default_minutes()
        state["active_until"] = now + minutes * 60.0
        _save_state(state)
        return _inline_reply(
            f"Enabled **Gemini.exe Fallback Mode** for **{minutes:g} minutes**.\n\n"
            "Prompts in this chat will automatically route to `Gemini.exe` (using 0 Antigravity quota).\n"
            "Type `!anti` anytime to switch back to Antigravity."
        )

    if re.fullmatch(r"!gemini\s+status", prompt, re.IGNORECASE):
        return _inline_reply(_format_status(state))

    if re.fullmatch(r"!gemini-last", prompt, re.IGNORECASE):
        return _inline_reply(_fetch_last_job(state))

    m_temp = re.match(r"^!gemini-temp(?:\s+([\s\S]*))?$", prompt, re.IGNORECASE)
    if m_temp:
        body = (m_temp.group(1) or "").strip()
        if not body:
            return _inline_reply("Provide a prompt after `!gemini-temp`, e.g. `!gemini-temp Summarize this topic`.")
        return _inline_reply(_run_delegate_sync(body, temp_chat=True, cwd=cwd))

    m_manual = re.match(r"^!gemini(?:\s+([\s\S]*))?$", prompt, re.IGNORECASE)
    if m_manual:
        body = (m_manual.group(1) or "").strip()
        if not body:
            return _inline_reply(_format_status(state))
        return _inline_reply(_run_delegate_sync(body, temp_chat=False, cwd=cwd))

    if float(state.get("active_until") or 0.0) > now and prompt:
        return _inline_reply(_run_delegate_sync(prompt, temp_chat=False, cwd=cwd))

    return {}


def dispatch_hook(payload: Dict[str, Any]) -> Dict[str, Any]:
    event = str(payload.get("hookEventName") or "")
    if event == "PreInvocation":
        return handle_pre_invocation(payload)
    if event == "Stop":
        return handle_stop(payload)
    return {}


def main() -> int:
    _configure_utf8_stdio()
    try:
        raw = sys.stdin.read()
        payload = json.loads(raw) if raw.strip() else {}
        if not isinstance(payload, dict):
            _emit_json({})
            return 0
        result = dispatch_hook(payload)
        _emit_json(result)
    except Exception as exc:
        print(f"[quota_fallback] unexpected error: {exc}", file=sys.stderr)
        _emit_json({})
    return 0


if __name__ == "__main__":
    sys.exit(main())
