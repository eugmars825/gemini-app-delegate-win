#!/usr/bin/env python3
"""
gemini-app-delegate — Universal cross-harness bridge to native Gemini desktop apps
(macOS Gemini.app Task Mode + Windows Gemini.exe dual-mode: Task Mode or Chat Mode).

Works from any AI coding agent or shell (Claude Code, Codex, Antigravity, Cursor,
OpenCode, PowerShell/Bash) via either:
  1. Standalone CLI:  gemini-app-delegate <doctor|folders|run|status|wait|read|jobs> ...
  2. Stdio MCP mode:  gemini-app-delegate --mcp

Key guarantees:
  - Background-first UI automation via `cua-driver` (`delivery_mode="background"`,
    element tokens). On Windows Electron surfaces that drop background text input,
    escalates only the refused input step to scoped foreground paste unless
    `--strict-background` is set.
  - Exclusive dispatch lock (`msvcrt.locking` on Windows, `fcntl.flock` on POSIX)
    around the short UI dispatch/harvest window; released immediately afterwards.
  - Least-privilege folder resolution for Task Mode: matches the deepest
    pre-authorized Connected Folder; refuses mounting `~` without `--allow-home`.
  - Git hygiene: when placing `.gemini-handoff/` inside a git repo, appends
    `.gemini-handoff/` only to `.git/info/exclude` (never mutates tracked `.gitignore`).
"""

from __future__ import annotations

import argparse
import contextlib
import importlib.util
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple

try:
    import fcntl  # type: ignore[import-not-found]
except ImportError:  # pragma: no cover - Windows
    fcntl = None  # type: ignore[assignment]

try:
    import msvcrt  # type: ignore[import-not-found]
except ImportError:  # pragma: no cover - POSIX
    msvcrt = None  # type: ignore[assignment]

from . import __version__

IS_WINDOWS = sys.platform == "win32"
IS_MACOS = sys.platform == "darwin"

_CACHE_ENV = os.environ.get("GEMINI_DELEGATE_CACHE_DIR")
CACHE_DIR = Path(_CACHE_ENV).expanduser() if _CACHE_ENV else (Path.home() / ".cache" / "gemini-app-delegate")
JOBS_DIR = CACHE_DIR / "jobs"
LOCK_FILE = CACHE_DIR / "dispatch.lock"
FOLDERS_CACHE_FILE = CACHE_DIR / "folders_cache.json"
FOLDERS_CACHE_TTL_SEC = 600
GEMINI_APP_BUNDLE = Path("/Applications/Gemini.app")
SENTINEL_PREFIX = "<!-- GEMINI_DELEGATE_DONE:"
SENTINEL_SUFFIX = " -->"
MAX_CONTEXT_CHARS = 48000

# Cross-platform UI roles (macOS AX* and Windows UIA)
BUTTON_ROLES = ("AXButton", "Button")
NAV_CLICK_ROLES = ("AXButton", "Button", "Hyperlink", "Link", "MenuItem")
MENU_ROLES = ("AXMenu", "Menu")
MENU_ITEM_ROLES = ("AXMenuItem", "MenuItem")
RADIO_ROLES = ("AXRadioButton", "RadioButton", "AXMenuItem", "MenuItem", "AXButton", "Button")
TEXT_INPUT_ROLES = ("AXTextArea", "Edit")
WINDOW_ROLES = ("AXWindow", "Window")
OUTLINE_ROLES = ("AXOutline", "Tree", "List")

# UI element identifiers and multilingual labels (zh-Hans & en) for Gemini.app / Gemini.exe
SIDEBAR_TOGGLE_IDS = ("sidebar_toggle",)
SIDEBAR_TOGGLE_LABELS = (
    "打开/关闭边栏",
    "主菜单",
    "收起边栏",
    "Toggle Sidebar",
    "Show Sidebar",
    "Hide Sidebar",
    "Main menu",
    "Open menu",
    "Close sidebar",
    "Expand menu",
    "Collapse menu",
)
CLOSE_SIDEBAR_LABELS = ("Close sidebar", "Hide Sidebar", "Collapse menu", "关闭边栏", "收起边栏")
NEW_CHAT_LABELS = ("发起新对话", "新对话", "New chat", "New Chat", "Gemini - new chat")
TASK_MODE_IDS = ("chat-input-mode-assign",)
TASK_MODE_LABELS = ("任务", "Task", "Tasks")
ASK_MODE_IDS = ("chat-input-mode-ask",)
FOLDER_BTN_LABELS = ("文件夹", "Folders", "Connected folders", "Folder")
SEND_BTN_IDS = ("send_button",)
SEND_BTN_LABELS = ("提交", "发送", "Submit", "Send", "Send message", "Send prompt")
STOP_BTN_IDS = ("stop_button",)
STOP_BTN_LABELS = ("停止回答", "停止生成", "Stop", "Stop responding", "Stop response", "Stop generating")
REMOVE_BTN_LABELS = ("移除", "Remove")
COPY_BTN_LABELS = ("Copy response", "Copy", "复制回答", "复制")
TEMP_CHAT_LABELS = ("Turn on temporary chat", "Temporary chat", "开启临时对话", "临时对话")
MODE_PICKER_CONTAINS = ("open mode picker", "mode picker", "选择模型", "切换模型")

_CJK_RE = re.compile(r"[\u4e00-\u9fff]")
_WIN_DRIVE_RE = re.compile(r"^[A-Za-z]:[\\/]")
_WIN_UNC_RE = re.compile(r"^\\\\[^\\]+\\[^\\]+")
_CHAT_APP_ID_RE = re.compile(r"/app/([a-zA-Z0-9_-]+)")
_DISPATCH_THREAD_LOCK = threading.Lock()


class DelegateError(RuntimeError):
    """Structured operational error with machine-readable code and optional details."""

    def __init__(self, message: str, *, code: str = "DELEGATE_ERROR", details: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.code = code
        self.details = details or {}


def _configure_utf8_stdio() -> None:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        reconf = getattr(stream, "reconfigure", None)
        if callable(reconf):
            try:
                reconf(encoding="utf-8", errors="replace")
            except Exception:
                pass


# ---------------------------------------------------------------------------
# Environment discovery & pure path/folder helpers
# ---------------------------------------------------------------------------


def find_gemini_app_path() -> Optional[Path]:
    """Locate native Gemini desktop binary/bundle on the current platform."""
    env_path = os.environ.get("GEMINI_APP_PATH")
    if env_path:
        p = Path(env_path).expanduser()
        if p.exists():
            return p

    if IS_WINDOWS:
        candidates: List[Path] = []
        local_app_data = os.environ.get("LOCALAPPDATA")
        if local_app_data:
            base = Path(local_app_data) / "Google" / "Gemini"
            candidates.append(base / "Gemini.exe")
            if base.is_dir():
                app_dirs = sorted(
                    [d for d in base.glob("app-*") if d.is_dir()],
                    key=lambda d: [int(x) if x.isdigit() else 0 for x in d.name.removeprefix("app-").split(".")],
                    reverse=True,
                )
                for app_dir in app_dirs:
                    candidates.append(app_dir / "Gemini.exe")
        for prog_env in ("ProgramFiles", "ProgramFiles(x86)"):
            prog = os.environ.get(prog_env)
            if prog:
                candidates.append(Path(prog) / "Google" / "Gemini" / "Gemini.exe")
        for cand in candidates:
            if cand.is_file():
                return cand
        return None

    for cand in (GEMINI_APP_BUNDLE, Path.home() / "Applications" / "Gemini.app"):
        if cand.exists():
            return cand
    return None


def resolve_cua_driver_bin(explicit: Optional[str] = None) -> Optional[str]:
    """Locate the `cua-driver` binary without hardcoding any username."""
    candidates: List[Optional[str]] = [
        explicit,
        os.environ.get("CUA_DRIVER_BIN"),
        shutil.which("cua-driver"),
        shutil.which("cua-driver.exe") if IS_WINDOWS else None,
    ]
    if IS_WINDOWS:
        local_app_data = os.environ.get("LOCALAPPDATA")
        app_data = os.environ.get("APPDATA")
        if local_app_data:
            candidates.extend(
                [
                    str(Path(local_app_data) / "Programs" / "trycua" / "cua-driver-rs" / "bin" / "cua-driver.exe"),
                    str(
                        Path(local_app_data)
                        / "uv"
                        / "tools"
                        / "cua-driver"
                        / "Lib"
                        / "site-packages"
                        / "cua_driver"
                        / "bin"
                        / "cua-driver.exe"
                    ),
                ]
            )
        if app_data:
            candidates.append(
                str(
                    Path(app_data)
                    / "uv"
                    / "tools"
                    / "cua-driver"
                    / "Lib"
                    / "site-packages"
                    / "cua_driver"
                    / "bin"
                    / "cua-driver.exe"
                )
            )
        candidates.append(str(Path.home() / ".local" / "bin" / "cua-driver.exe"))
        try:
            spec = importlib.util.find_spec("cua_driver")
            if spec and spec.origin:
                candidates.append(str(Path(spec.origin).parent / "bin" / "cua-driver.exe"))
        except Exception:
            pass
    else:
        candidates.extend(
            [
                "/Applications/CuaDriver.app/Contents/MacOS/cua-driver",
                str(Path.home() / ".local" / "bin" / "cua-driver"),
                "/opt/homebrew/bin/cua-driver",
                "/usr/local/bin/cua-driver",
            ]
        )

    for cand in candidates:
        if not cand:
            continue
        p = Path(cand)
        if not p.is_file():
            continue
        if IS_WINDOWS or os.access(p, os.X_OK):
            return str(p)
    return None


def expand_real_path(raw: str) -> Path:
    return Path(os.path.expandvars(os.path.expanduser(raw))).resolve()


def _same_path(a: Path, b: Path) -> bool:
    if IS_WINDOWS:
        return os.path.normcase(str(a)) == os.path.normcase(str(b))
    return a == b


def is_subpath(child: Path, parent: Path) -> bool:
    try:
        child.relative_to(parent)
        return True
    except ValueError:
        if IS_WINDOWS:
            try:
                Path(os.path.normcase(str(child))).relative_to(Path(os.path.normcase(str(parent))))
                return True
            except ValueError:
                return False
        return False


def _is_folder_path_text(val: str) -> bool:
    if not val:
        return False
    if val.startswith("~") or val.startswith("/"):
        return True
    if _WIN_DRIVE_RE.match(val) or _WIN_UNC_RE.match(val):
        return True
    return False


def choose_default_handoff_root(authorized_folders: Optional[List[Dict[str, str]]] = None) -> Path:
    """
    Determine a zero-config default handoff directory:
      1. `$GEMINI_DELEGATE_HANDOFF_DIR` if explicitly configured
      2. First matching pre-authorized safe root in priority order:
         `~/dev`, `~/Documents`, `~/Downloads`, `~/Desktop`, or any non-home folder under `$HOME`
      3. Fallback: `~/Downloads/gemini-handoff`
    """
    env_dir = os.environ.get("GEMINI_DELEGATE_HANDOFF_DIR")
    if env_dir:
        return expand_real_path(env_dir)

    home = Path.home().resolve()
    folders = authorized_folders or []
    resolved_set: List[Path] = []
    for item in folders:
        raw_p = item.get("path")
        if not raw_p:
            continue
        rp = expand_real_path(raw_p)
        if not _same_path(rp, home):
            resolved_set.append(rp)

    for preferred in (home / "dev", home / "Documents", home / "Downloads", home / "Desktop"):
        pref_res = preferred.resolve()
        if any(_same_path(pref_res, x) for x in resolved_set):
            return pref_res / "gemini-handoff"

    for folder_path in sorted(resolved_set, key=lambda p: len(p.parts)):
        if is_subpath(folder_path, home):
            return folder_path / "gemini-handoff"

    return (home / "Downloads" / "gemini-handoff").resolve()


def resolve_authorized_folder(
    target_path: Path,
    authorized_folders: List[Dict[str, str]],
    *,
    allow_home: bool = False,
) -> Dict[str, str]:
    """
    Pick the deepest (most specific / least-privilege) pre-authorized Connected Folder
    that contains `target_path`.

    Refuses matching the entire home directory (`~`) unless `allow_home=True`.
    """
    target = target_path.resolve()
    home = Path.home().resolve()
    candidates: List[Tuple[int, Dict[str, str]]] = []
    home_candidate: Optional[Dict[str, str]] = None

    for item in authorized_folders:
        raw_path = item.get("path") or ""
        if not raw_path:
            continue
        folder_path = expand_real_path(raw_path)
        if is_subpath(target, folder_path):
            if _same_path(folder_path, home):
                home_candidate = item
            else:
                candidates.append((len(folder_path.parts), item))

    if candidates:
        candidates.sort(key=lambda pair: pair[0], reverse=True)
        return candidates[0][1]

    if home_candidate is not None:
        if allow_home:
            return home_candidate
        raise DelegateError(
            f"Target path '{target}' only falls under home directory '~'. "
            "Refusing to mount the entire home directory by default. "
            "Place the workdir under a narrower pre-authorized folder (e.g. ~/Downloads or ~/Documents), "
            "add this folder once in Gemini (Task -> Folders -> Add new folder...), or pass --allow-home explicitly.",
            code="HOME_MOUNT_REFUSED",
            details={
                "target": str(target),
                "authorized_folders": [f["path"] for f in authorized_folders],
            },
        )

    raise DelegateError(
        f"Target path '{target}' is not inside any pre-authorized Connected Folder in Gemini. "
        "Add the folder once in Gemini (Task -> Folders -> Add new folder...), "
        "or choose a workdir inside one of the authorized folders.",
        code="FOLDER_NOT_AUTHORIZED",
        details={
            "target": str(target),
            "authorized_folders": [f["path"] for f in authorized_folders],
        },
    )


def ensure_git_local_exclude(workdir: Path, pattern: str = ".gemini-handoff/") -> bool:
    """
    If `workdir` is inside a git repository, ensure `pattern` is present in
    `.git/info/exclude` (never modifies tracked `.gitignore`).
    """
    try:
        proc = subprocess.run(
            ["git", "-C", str(workdir), "rev-parse", "--git-dir"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=5,
        )
    except Exception:
        return False

    if proc.returncode != 0:
        return False

    git_dir_raw = proc.stdout.strip()
    if not git_dir_raw:
        return False
    git_dir = Path(git_dir_raw)
    if not git_dir.is_absolute():
        git_dir = (workdir / git_dir).resolve()
    exclude_file = git_dir / "info" / "exclude"
    exclude_file.parent.mkdir(parents=True, exist_ok=True)
    existing = exclude_file.read_text(encoding="utf-8") if exclude_file.exists() else ""
    lines = [line.strip() for line in existing.splitlines()]
    if pattern.strip() in lines or pattern.rstrip("/") in lines:
        return False
    prefix = "" if (not existing or existing.endswith("\n")) else "\n"
    with exclude_file.open("a", encoding="utf-8") as fh:
        fh.write(f"{prefix}{pattern}\n")
    return True


def make_job_id() -> str:
    ts = datetime.now().strftime("%Y%m%d-%H%M%S")
    return f"gem-{ts}-{secrets.token_hex(3)}"


def make_sentinel(job_id: str) -> str:
    return f"{SENTINEL_PREFIX}{job_id}{SENTINEL_SUFFIX}"


def has_sentinel(text: str, job_id: str) -> bool:
    return make_sentinel(job_id) in text


def strip_sentinel(text: str, job_id: str) -> str:
    return text.replace(make_sentinel(job_id), "").rstrip() + "\n"


def detect_caller(explicit: Optional[str] = None) -> str:
    if explicit:
        return explicit
    for env_key, name in (
        ("ANTIGRAVITY_CONVERSATION_ID", "antigravity"),
        ("CODEX_THREAD_ID", "codex"),
        ("CLAUDECODE", "claude-code"),
        ("CURSOR_AGENT", "cursor"),
        ("OPENCODE", "opencode"),
    ):
        if os.environ.get(env_key):
            return name
    return "cli"


def detect_prompt_lang(prompt: str, lang: str = "auto") -> str:
    if lang in ("en", "zh"):
        return lang
    return "zh" if _CJK_RE.search(prompt) else "en"


def build_task_markdown(
    *,
    job_id: str,
    prompt: str,
    workdir: Path,
    result_file: Path,
    context_files: List[str],
    direct_edit: bool,
    caller: str,
    lang: str = "auto",
) -> str:
    sentinel = make_sentinel(job_id)
    resolved_lang = detect_prompt_lang(prompt, lang)

    if resolved_lang == "zh":
        ctx_block = ""
        if context_files:
            lines = "\n".join(f"- `{p}`" for p in context_files)
            ctx_block = f"\n## 参考上下文文件\n{lines}\n"
        edit_policy = (
            f"- **允许直接修改工作目录 `{workdir}` 内的目标文件**（仅限任务明确要求修改的范围，禁止修改无关文件或运行破坏性 git 命令），"
            f"并在 `{result_file}` 中汇总改了哪些文件、核心变更与验证结果。"
            if direct_edit
            else f"- **只读分析工作目录 `{workdir}`**，将全部产出直接写入 `{result_file}`（或任务明确指定的输出路径），不要修改项目既有源码。"
        )
        return f"""# Delegated Task ({job_id})

- **Job ID**: `{job_id}`
- **Caller**: `{caller}`
- **Workdir**: `{workdir}`
- **Result File**: `{result_file}`
{ctx_block}
## 任务目标

{prompt.strip()}

## 执行约束（务必严格遵守）

{edit_policy}
- **禁止停下来反问澄清**：若存在非关键细节不确定，请采用最合理的默认方案直接完成，并在报告末尾列出假设。
- **善用内置免审批能力**：可直接读写已授权目录内的本地文件，使用离线工具，并可直接调用内置免审批的 `google:search` / `google:browse` 联网检索。
- **禁止触发终端联网审批阻塞**：不要在终端里发起会弹人工确认卡片的网络请求。如果某一步必须依赖宿主浏览器或终端出网，请把所需步骤清楚写在报告的 `## Host Agent Follow-ups` 小节中，然后立即写回结果文件。
- **完成标记（必须包含）**：在全部工作完成并写完 `{result_file}` 后，请确保 `{result_file}` 的**最后一行**严格包含以下标记：

{sentinel}
"""

    ctx_block = ""
    if context_files:
        lines = "\n".join(f"- `{p}`" for p in context_files)
        ctx_block = f"\n## Context Files\n{lines}\n"
    edit_policy = (
        f"- **Direct edits permitted inside `{workdir}`**: edit only files strictly required by the task "
        f"(never run destructive git commands or touch unrelated files), and summarize all changed files in `{result_file}`."
        if direct_edit
        else f"- **Read-only analysis of `{workdir}`**: write all deliverables to `{result_file}` "
        "(or explicitly requested output paths) without modifying existing source files."
    )
    return f"""# Delegated Task ({job_id})

- **Job ID**: `{job_id}`
- **Caller**: `{caller}`
- **Workdir**: `{workdir}`
- **Result File**: `{result_file}`
{ctx_block}
## Task Objective

{prompt.strip()}

## Execution Constraints

{edit_policy}
- **Do not pause to ask clarifying questions**: pick sensible defaults, document any assumptions at the end of the report, and complete the task end-to-end.
- **Use approval-free capabilities**: read/write local files in the connected folder(s), run offline tools, and use built-in approval-free `google:search` / `google:browse` when web research is needed.
- **Avoid terminal network approval prompts**: do not run commands that trigger interactive network approval cards. If a step requires host browser login or terminal networking, list the exact handoff steps under `## Host Agent Follow-ups` and finish writing the result file.
- **Completion sentinel (required)**: once all work is complete, ensure the **final line** of `{result_file}` contains this exact marker:

{sentinel}
"""


def build_dispatch_prompt(task_file: Path, result_file: Path, lang: str) -> str:
    if lang == "zh":
        return (
            f"请直接读取 `{task_file}` 并严格按其中要求执行，最终将完整结果及结尾完成标记写入 `{result_file}`。"
            "无需反问，直接执行。"
        )
    return (
        f"Read `{task_file}` and execute all instructions directly. "
        f"Write the complete report ending with the required completion marker to `{result_file}`. "
        "Do not ask clarifying questions; proceed immediately."
    )


def _read_context_files_for_chat(
    context_files: List[str],
    *,
    workdir: Optional[Path] = None,
    max_total_chars: int = MAX_CONTEXT_CHARS,
) -> Tuple[str, List[str]]:
    """
    Read UTF-8 text `--context-file` inputs to embed directly inside a Chat Mode prompt
    (since Windows Gemini.exe does not yet expose Connected Folders).
    """
    warnings: List[str] = []
    if not context_files:
        return "", warnings

    chunks: List[str] = []
    used_chars = 0

    for raw in context_files:
        raw_str = str(raw)
        p = Path(os.path.expandvars(os.path.expanduser(raw_str)))
        if not p.is_absolute() and workdir is not None:
            p = workdir / p
        try:
            resolved = p.resolve()
        except Exception:
            resolved = p

        if not resolved.exists() or not resolved.is_file():
            warnings.append(f"Context file not found and skipped: {raw_str}")
            continue

        try:
            raw_bytes = resolved.read_bytes()
        except Exception as exc:
            warnings.append(f"Failed to read context file {raw_str}: {exc}")
            continue

        if b"\x00" in raw_bytes[:4096]:
            warnings.append(f"Skipped binary context file in Chat Mode: {raw_str}")
            continue

        text = raw_bytes.decode("utf-8", errors="replace")
        remaining = max_total_chars - used_chars
        if remaining <= 0:
            warnings.append(f"Context budget ({max_total_chars} chars) exhausted; skipped remaining file: {raw_str}")
            continue

        if len(text) > remaining:
            text = text[:remaining] + "\n...[truncated due to context budget]..."
            warnings.append(f"Truncated context file to fit {max_total_chars}-char Chat Mode budget: {raw_str}")

        used_chars += len(text)
        chunks.append(f"### Context File: `{raw_str}`\n```text\n{text}\n```")

    return ("\n\n".join(chunks), warnings)


def build_chat_prompt(
    *,
    job_id: str,
    prompt: str,
    context_files: List[str],
    workdir: Optional[Path],
    direct_edit: bool,
    lang: str = "auto",
) -> Tuple[str, List[str]]:
    """Build a self-contained Chat Mode prompt for Gemini.exe without relying on Connected Folders."""
    resolved_lang = detect_prompt_lang(prompt, lang)
    ctx_block, warnings = _read_context_files_for_chat(context_files, workdir=workdir)

    if direct_edit:
        warnings.append(
            "Windows Chat Mode cannot edit local files directly; Gemini will return code diffs/contents for the host agent to apply."
        )

    parts: List[str] = [prompt.strip()]
    if ctx_block:
        header = "## 参考上下文文件" if resolved_lang == "zh" else "## Reference Context Files"
        parts.append(f"{header}\n\n{ctx_block}")

    if resolved_lang == "zh":
        instr = [
            f"请直接给出完整、自洽的最终 Markdown 回复（任务 ID: `{job_id}`）。",
            "不要停下来反问或请求确认；若存在非关键细节不确定，请采用最合理的默认方案并简要列出假设。",
        ]
        if direct_edit:
            instr.append("由于当前环境无法直接写入本地文件系统，请以清晰的 Patch / 文件块形式输出建议修改内容。")
        parts.append("\n".join(f"- {line}" for line in instr))
    else:
        instr = [
            f"Respond directly with the complete final Markdown deliverable (Job ID: `{job_id}`).",
            "Do not pause to ask clarifying questions; pick sensible defaults and note brief assumptions if needed.",
        ]
        if direct_edit:
            instr.append("Output exact file edits or patches clearly so the host coding agent can apply them locally.")
        parts.append("\n".join(f"- {line}" for line in instr))

    return "\n\n".join(parts), warnings


# ---------------------------------------------------------------------------
# cua-driver cross-platform client
# ---------------------------------------------------------------------------


def _window_area(win: Dict[str, Any]) -> float:
    b = win.get("bounds") or {}
    w = b.get("width", b.get("w", 0))
    h = b.get("height", b.get("h", 0))
    try:
        return float(w) * float(h)
    except Exception:
        return 0.0


def _frame_center(el: Dict[str, Any]) -> Optional[Tuple[float, float]]:
    frame = el.get("screenshot_frame") or el.get("frame")
    if not isinstance(frame, dict):
        return None
    try:
        x = float(frame["x"])
        y = float(frame["y"])
        w = float(frame.get("w", frame.get("width", 0)))
        h = float(frame.get("h", frame.get("height", 0)))
        if w <= 0 or h <= 0:
            return None
        return (x + w / 2.0, y + h / 2.0)
    except Exception:
        return None


class CuaClient:
    def __init__(
        self,
        binary: Optional[str] = None,
        session: Optional[str] = None,
        *,
        strict_background: bool = False,
    ):
        self.binary = resolve_cua_driver_bin(binary)
        self.session = session or f"gemini-delegate-{os.getpid()}-{secrets.token_hex(3)}"
        self.strict_background = strict_background

    def _require_binary(self) -> str:
        if not self.binary:
            if IS_WINDOWS:
                msg = (
                    "cua-driver binary not found. Install it on Windows via PowerShell:\n"
                    "  irm https://cua.ai/driver/install.ps1 | iex\n"
                    "or with uv:\n"
                    "  uv tool install cua-driver\n"
                    "Or set CUA_DRIVER_BIN to the path of cua-driver.exe."
                )
            else:
                msg = (
                    "cua-driver binary not found. Install it on macOS via:\n"
                    "  brew install --cask cuadriver\n"
                    "or:\n"
                    "  curl -fsSL https://cua.ai/driver/install.sh | bash\n"
                    "Then grant Accessibility permission via `cua-driver permissions grant`."
                )
            raise DelegateError(msg, code="CUA_DRIVER_NOT_FOUND")
        return self.binary

    def call(self, tool: str, args: Optional[Dict[str, Any]] = None, *, timeout: float = 25.0) -> Any:
        binary = self._require_binary()
        payload = dict(args or {})
        payload.setdefault("session", self.session)
        payload_json = json.dumps(payload, ensure_ascii=False)

        if IS_WINDOWS:
            cmd = [binary, tool]
            proc = subprocess.run(
                cmd,
                input=payload_json,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
            )
        else:
            cmd = [binary, "call", tool, payload_json]
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
            )

        out = proc.stdout.strip()
        err = proc.stderr.strip()
        parsed: Optional[Dict[str, Any]] = None
        if out:
            try:
                cand = json.loads(out)
                if isinstance(cand, dict):
                    parsed = cand
            except json.JSONDecodeError:
                parsed = None

        if proc.returncode != 0:
            cua_code = parsed.get("code") if parsed else None
            raise DelegateError(
                f"cua-driver {tool} failed (rc={proc.returncode}): {(parsed or {}).get('message') or err or out}",
                code="CUA_CALL_FAILED",
                details={
                    "tool": tool,
                    "rc": proc.returncode,
                    "cua_code": cua_code,
                    "response": parsed,
                    "stderr": err[:500],
                    "stdout": out[:500],
                },
            )
        if not out:
            return {}
        return parsed if parsed is not None else {"raw": out}

    def end_session(self) -> None:
        try:
            self.call("end_session", {}, timeout=5.0)
        except Exception:
            pass

    def _select_gemini_window(self, windows: List[Dict[str, Any]]) -> Tuple[int, int, Dict[str, Any]]:
        named = [
            w
            for w in windows
            if not w.get("app_name") or "gemini" in str(w.get("app_name", "")).lower()
        ]
        pool = named or windows
        layer0 = [w for w in pool if w.get("layer", 0) == 0]
        if layer0:
            pool = layer0
        large = [
            w
            for w in pool
            if float((w.get("bounds") or {}).get("width", (w.get("bounds") or {}).get("w", 0))) >= 150
            and float((w.get("bounds") or {}).get("height", (w.get("bounds") or {}).get("h", 0))) >= 150
        ]
        if large:
            pool = large
        pool.sort(key=_window_area, reverse=True)
        win = pool[0]
        return int(win["pid"]), int(win["window_id"]), win

    def find_gemini_window(self, *, auto_launch: bool = False) -> Tuple[int, int, Dict[str, Any]]:
        res = self.call("list_windows", {"app": "Gemini"})
        windows = res.get("windows") if isinstance(res, dict) else None

        if not windows and auto_launch:
            app_path = find_gemini_app_path()
            if app_path is not None:
                if IS_WINDOWS:
                    self.call("launch_app", {"path": str(app_path)}, timeout=20.0)
                else:
                    self.call("launch_app", {"name": "Gemini"}, timeout=20.0)
                deadline = time.monotonic() + 15.0
                while time.monotonic() < deadline:
                    time.sleep(0.8)
                    res2 = self.call("list_windows", {"app": "Gemini"})
                    windows = res2.get("windows") if isinstance(res2, dict) else None
                    if windows:
                        break

        if not windows:
            hint_path = find_gemini_app_path() or (GEMINI_APP_BUNDLE if IS_MACOS else Path("%LOCALAPPDATA%\\Google\\Gemini\\Gemini.exe"))
            raise DelegateError(
                f"Gemini desktop window not found. Open {hint_path} so its main window exists.",
                code="GEMINI_WINDOW_NOT_FOUND",
            )
        return self._select_gemini_window(list(windows))

    def get_elements(
        self,
        pid: int,
        window_id: int,
        *,
        max_depth: int = 18,
        max_elements: int = 300,
        timeout_ms: int = 8000,
        query: Optional[str] = None,
        include_screenshot: bool = False,
        screenshot_out_file: Optional[str] = None,
        tree_format: str = "elements",
        retry_lazy: bool = True,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "pid": pid,
            "window_id": window_id,
            "include_accessibility_tree": True,
            "include_screenshot": include_screenshot,
            "max_depth": max_depth,
            "max_elements": max_elements,
            "timeout_ms": timeout_ms,
            "tree_format": tree_format,
        }
        if screenshot_out_file:
            payload["screenshot_out_file"] = screenshot_out_file
        if query:
            payload["query"] = query

        attempts = 3 if (IS_WINDOWS and query is None and retry_lazy) else 1
        res: Dict[str, Any] = {}
        for idx in range(attempts):
            res = self.call("get_window_state", payload, timeout=max(15.0, timeout_ms / 1000.0 + 10.0))
            if not isinstance(res, dict) or "elements" not in res:
                raise DelegateError(
                    f"Unexpected get_window_state response: {str(res)[:300]}",
                    code="CUA_UNEXPECTED_STATE",
                )
            els = res.get("elements") or []
            has_doc = any(e.get("role") in ("Document", "AXWebArea") for e in els)
            if has_doc or len(els) > 4 or idx == attempts - 1:
                return res
            time.sleep(1.0)
        return res

    def _run_with_escalation(self, tool: str, args: Dict[str, Any]) -> Any:
        bg_args = dict(args, delivery_mode="background")
        try:
            return self.call(tool, bg_args)
        except DelegateError as exc:
            if exc.details.get("cua_code") == "background_unavailable":
                if self.strict_background:
                    raise DelegateError(
                        f"cua-driver reported `background_unavailable` for {tool} and `--strict-background` forbids foreground escalation.",
                        code="BACKGROUND_UNAVAILABLE",
                        details=exc.details,
                    ) from exc
                fg_args = dict(args, delivery_mode="foreground")
                return self.call(tool, fg_args)
            raise

    def click_token(
        self,
        pid: int,
        window_id: int,
        token: str,
        *,
        action: Optional[str] = None,
        allow_ax_25204: bool = False,
    ) -> Any:
        args: Dict[str, Any] = {
            "pid": pid,
            "window_id": window_id,
            "element_token": token,
        }
        if action:
            args["action"] = action
        try:
            return self._run_with_escalation("click", args)
        except DelegateError as exc:
            # macOS NSMenu popups frequently return -25204 from AXPress even though the menu opened cleanly.
            if allow_ax_25204 and "-25204" in str(exc):
                return {"warning": "ax_25204_ignored"}
            raise

    def type_into(self, pid: int, window_id: int, token: str, text: str) -> Any:
        return self._run_with_escalation(
            "type_text",
            {
                "pid": pid,
                "window_id": window_id,
                "element_token": token,
                "text": text,
            },
        )

    def press_key(
        self,
        pid: int,
        window_id: int,
        key: str,
        *,
        token: Optional[str] = None,
        x: Optional[float] = None,
        y: Optional[float] = None,
    ) -> Any:
        args: Dict[str, Any] = {
            "pid": pid,
            "window_id": window_id,
            "key": key,
        }
        if token:
            args["element_token"] = token
        elif x is not None and y is not None:
            args["x"] = x
            args["y"] = y
        return self._run_with_escalation("press_key", args)

    def clipboard_read_text(self) -> Optional[str]:
        try:
            res = self.call("clipboard_read", {"include_text": True}, timeout=10.0)
            if isinstance(res, dict) and "text" in res and res["text"] is not None:
                return str(res["text"])
        except Exception:
            pass
        return None

    def clipboard_write_text(self, text: str) -> None:
        self.call("clipboard_write", {"text": text}, timeout=10.0)

    def paste_into_element(
        self,
        pid: int,
        window_id: int,
        find_target: Callable[[List[Dict[str, Any]]], Optional[Dict[str, Any]]],
        text: str,
    ) -> str:
        """
        Insert prompt text reliably into Gemini's composer box.
        1. For short single-line prompts, attempts background `type_text` first.
        2. On `background_unavailable` or multi-line/long prompts (unless `--strict-background`),
           captures target screenshot coordinates and uses scoped foreground Ctrl+V / Cmd+V paste,
           preserving any prior plain-text clipboard contents.
        """
        if IS_MACOS or ("\n" not in text and len(text) <= 180):
            st = self.get_elements(pid, window_id, max_depth=22, max_elements=450, timeout_ms=8000)
            target = find_target(filter_gemini_web_elements(st["elements"]))
            if not target:
                raise DelegateError("Could not find Gemini prompt input box.", code="TEXTAREA_MISSING")
            try:
                self.type_into(pid, window_id, target["element_token"], text)
                return "type_text"
            except DelegateError as exc:
                if exc.code == "BACKGROUND_UNAVAILABLE":
                    raise
                if not (IS_WINDOWS or exc.details.get("cua_code") == "background_unavailable"):
                    raise

        if self.strict_background:
            st = self.get_elements(pid, window_id, max_depth=22, max_elements=450, timeout_ms=8000)
            target = find_target(filter_gemini_web_elements(st["elements"]))
            if not target:
                raise DelegateError("Could not find Gemini prompt input box.", code="TEXTAREA_MISSING")
            self.call(
                "type_text",
                {
                    "pid": pid,
                    "window_id": window_id,
                    "element_token": target["element_token"],
                    "text": text,
                    "delivery_mode": "background",
                },
            )
            return "type_text"

        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        tmp_png = CACHE_DIR / f"probe-{os.getpid()}-{secrets.token_hex(4)}.png"
        target = None
        st_shot: Dict[str, Any] = {}
        try:
            for attempt in range(3):
                st_shot = self.get_elements(
                    pid,
                    window_id,
                    max_depth=25,
                    max_elements=600,
                    timeout_ms=10000,
                    include_screenshot=True,
                    screenshot_out_file=str(tmp_png),
                )
                cur_els = filter_gemini_web_elements(st_shot["elements"])
                target = find_target(cur_els)
                if target is None and find_element(cur_els, roles=BUTTON_ROLES, labels=DISMISS_DIALOG_LABELS) is not None:
                    cur_els = _dismiss_promo_if_blocking(self, pid, window_id, cur_els)
                    st_shot = self.get_elements(
                        pid,
                        window_id,
                        max_depth=25,
                        max_elements=600,
                        timeout_ms=10000,
                        include_screenshot=True,
                        screenshot_out_file=str(tmp_png),
                    )
                    target = find_target(filter_gemini_web_elements(st_shot["elements"]))
                if target is not None:
                    break
                if attempt < 2:
                    time.sleep(0.6)
            if not target:
                raise DelegateError("Could not find Gemini prompt input box.", code="TEXTAREA_MISSING")
            center = _frame_center(target)
            if center is None:
                raise DelegateError(
                    "Prompt input box has no visible screenshot coordinates for paste focus.",
                    code="TEXTAREA_BOUNDS_MISSING",
                )
            cx, cy = center
        finally:
            try:
                if tmp_png.exists():
                    tmp_png.unlink()
            except Exception:
                pass

        prior_clip = self.clipboard_read_text()
        try:
            self.clipboard_write_text(text)
            mod_key = "cmd" if IS_MACOS else "ctrl"
            self.call(
                "press_key",
                {
                    "pid": pid,
                    "window_id": window_id,
                    "key": "v",
                    "modifiers": [mod_key],
                    "x": cx,
                    "y": cy,
                    "delivery_mode": "foreground",
                },
                timeout=20.0,
            )
            time.sleep(0.35)
        finally:
            if prior_clip is not None:
                try:
                    self.clipboard_write_text(prior_clip)
                except Exception:
                    pass
        return "clipboard_paste"


# ---------------------------------------------------------------------------
# Element matchers on cua-driver structured elements JSON
# ---------------------------------------------------------------------------


def filter_gemini_web_elements(elements: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    On Windows Electron Gemini.exe, the top window bar (`app://bundle/src/top_bar/top_bar.html`)
    also exposes a Button named 'Main menu'. Exclude any `Document` rooted at `app://bundle/`
    and all its descendants so selectors always target Gemini web UI controls.
    """
    excluded_indices: set[int] = set()
    by_parent: Dict[int, List[int]] = {}

    for el in elements:
        idx = el.get("element_index")
        if not isinstance(idx, int):
            continue
        pidx = el.get("parent_index")
        if isinstance(pidx, int):
            by_parent.setdefault(pidx, []).append(idx)
        val = str(el.get("value") or "")
        lbl = str(el.get("label") or "")
        if el.get("role") in ("Document", "AXWebArea") and (
            val.startswith("app://bundle/") or lbl.startswith("app://bundle/")
        ):
            excluded_indices.add(idx)

    if not excluded_indices:
        return elements

    queue = list(excluded_indices)
    while queue:
        cur = queue.pop()
        for child_idx in by_parent.get(cur, []):
            if child_idx not in excluded_indices:
                excluded_indices.add(child_idx)
                queue.append(child_idx)

    return [el for el in elements if el.get("element_index") not in excluded_indices]


def _el_texts(el: Dict[str, Any]) -> Tuple[str, str, str, str]:
    return (
        str(el.get("identifier") or ""),
        str(el.get("label") or ""),
        str(el.get("description") or ""),
        str(el.get("title") or ""),
    )


def find_element(
    elements: Iterable[Dict[str, Any]],
    *,
    roles: Optional[Tuple[str, ...]] = None,
    ids: Tuple[str, ...] = (),
    labels: Tuple[str, ...] = (),
    label_contains: Tuple[str, ...] = (),
    help_contains: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    matches = find_all_elements(
        elements,
        roles=roles,
        ids=ids,
        labels=labels,
        label_contains=label_contains,
        help_contains=help_contains,
    )
    return matches[0] if matches else None


def find_all_elements(
    elements: Iterable[Dict[str, Any]],
    *,
    roles: Optional[Tuple[str, ...]] = None,
    ids: Tuple[str, ...] = (),
    labels: Tuple[str, ...] = (),
    label_contains: Tuple[str, ...] = (),
    help_contains: Optional[str] = None,
) -> List[Dict[str, Any]]:
    has_filters = bool(ids or labels or label_contains or help_contains)
    lowered_substrings = tuple(s.lower() for s in label_contains if s)
    out: List[Dict[str, Any]] = []
    for el in elements:
        if roles and el.get("role") not in roles:
            continue
        if not has_filters:
            out.append(el)
            continue
        eid, lbl, desc, title = _el_texts(el)
        if ids and eid in ids:
            out.append(el)
            continue
        if labels and any(x in labels for x in (lbl, desc, title)):
            out.append(el)
            continue
        if lowered_substrings:
            hay = " ".join(x for x in (lbl, desc, title) if x).lower()
            if any(sub in hay for sub in lowered_substrings):
                out.append(el)
                continue
        if help_contains and help_contains in str(el.get("help") or ""):
            out.append(el)
            continue
    return out


def find_folder_chip_button(elements: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """
    Find either the initial '文件夹'/'Folders' button or an already-attached folder chip button
    (which sits immediately after '移除'/'Remove').
    """
    btn = find_element(elements, roles=BUTTON_ROLES, labels=FOLDER_BTN_LABELS)
    if btn:
        return btn
    for idx, el in enumerate(elements):
        if el.get("role") in BUTTON_ROLES and any(x in REMOVE_BTN_LABELS for x in _el_texts(el)[1:]):
            if idx + 1 < len(elements) and elements[idx + 1].get("role") in BUTTON_ROLES:
                return elements[idx + 1]
    return None


def parse_folder_menu_items(elements: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Extract all pre-authorized folder entries from the opened AXMenu / UIA Menu."""
    if not find_element(elements, roles=MENU_ROLES):
        return []
    items: List[Dict[str, Any]] = []
    for el in elements:
        if el.get("role") not in MENU_ITEM_ROLES:
            continue
        if el.get("enabled") is False:
            continue
        val = str(el.get("value") or "").strip()
        title = str(el.get("title") or el.get("label") or "").strip()
        if not _is_folder_path_text(val):
            continue
        items.append(
            {
                "name": title,
                "path": val,
                "resolved_path": str(expand_real_path(val)),
                "element_token": el.get("element_token"),
            }
        )
    return items


# ---------------------------------------------------------------------------
# Cross-platform Lock & Job ledger persistence
# ---------------------------------------------------------------------------


@contextlib.contextmanager
def dispatch_lock(timeout_sec: float = 60.0):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + timeout_sec
    thread_acquired = _DISPATCH_THREAD_LOCK.acquire(timeout=max(0.01, timeout_sec))
    if not thread_acquired:
        raise DelegateError(
            f"Timed out waiting {timeout_sec}s for in-process Gemini dispatch lock.",
            code="LOCK_TIMEOUT",
        )

    fh = None
    file_locked = False
    try:
        if IS_WINDOWS and msvcrt is not None:
            fh = LOCK_FILE.open("a+b")
            fh.seek(0, os.SEEK_END)
            if fh.tell() == 0:
                fh.write(b"0")
                fh.flush()
            while True:
                try:
                    fh.seek(0)
                    msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
                    file_locked = True
                    break
                except OSError:
                    if time.monotonic() >= deadline:
                        raise DelegateError(
                            f"Timed out waiting {timeout_sec}s for Gemini dispatch lock ({LOCK_FILE}).",
                            code="LOCK_TIMEOUT",
                        )
                    time.sleep(0.15)
        elif fcntl is not None:
            fh = LOCK_FILE.open("a+", encoding="utf-8")
            while True:
                try:
                    fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                    file_locked = True
                    break
                except BlockingIOError:
                    if time.monotonic() >= deadline:
                        raise DelegateError(
                            f"Timed out waiting {timeout_sec}s for Gemini dispatch lock ({LOCK_FILE}).",
                            code="LOCK_TIMEOUT",
                        )
                    time.sleep(0.15)
        yield
    finally:
        if fh is not None:
            if file_locked:
                try:
                    if IS_WINDOWS and msvcrt is not None:
                        fh.seek(0)
                        msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
                    elif fcntl is not None:
                        fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
                except Exception:
                    pass
            try:
                fh.close()
            except Exception:
                pass
        _DISPATCH_THREAD_LOCK.release()


def save_job(meta: Dict[str, Any]) -> Path:
    JOBS_DIR.mkdir(parents=True, exist_ok=True)
    path = JOBS_DIR / f"{meta['job_id']}.json"
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)
    return path


def load_job(job_id: str) -> Dict[str, Any]:
    path = JOBS_DIR / f"{job_id}.json"
    if not path.exists():
        raise DelegateError(f"Unknown job_id: {job_id}", code="JOB_NOT_FOUND")
    return json.loads(path.read_text(encoding="utf-8"))


def list_all_jobs(limit: int = 20) -> List[Dict[str, Any]]:
    if not JOBS_DIR.exists():
        return []
    files = sorted(JOBS_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    out: List[Dict[str, Any]] = []
    for p in files[:limit]:
        try:
            out.append(json.loads(p.read_text(encoding="utf-8")))
        except Exception:
            continue
    return out


def _read_cached_folders() -> List[Dict[str, str]]:
    if not FOLDERS_CACHE_FILE.exists():
        return []
    try:
        cached = json.loads(FOLDERS_CACHE_FILE.read_text(encoding="utf-8"))
        return cached.get("folders", [])
    except Exception:
        return []


def _write_cached_folders(clean: List[Dict[str, str]]) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    FOLDERS_CACHE_FILE.write_text(
        json.dumps({"updated_at": time.time(), "folders": clean}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


# ---------------------------------------------------------------------------
# Core UI operations (run under short-lived dispatch_lock)
# ---------------------------------------------------------------------------


def _dismiss_open_menu_if_any(cua: CuaClient, pid: int, window_id: int) -> None:
    try:
        state = cua.get_elements(
            pid,
            window_id,
            max_depth=10,
            max_elements=100,
            timeout_ms=3000,
            query="AXMenu|Menu",
            retry_lazy=False,
        )
        menu = find_element(filter_gemini_web_elements(state["elements"]), roles=MENU_ROLES)
        if menu:
            if IS_WINDOWS:
                cua.press_key(pid, window_id, "escape", token=menu.get("element_token"))
            else:
                cua.click_token(pid, window_id, menu["element_token"], action="AXCancel", allow_ax_25204=True)
            time.sleep(0.3)
    except Exception:
        pass


def _find_gemini_doc_url(elements: List[Dict[str, Any]]) -> str:
    for el in elements:
        if el.get("role") in ("Document", "AXWebArea"):
            val = str(el.get("value") or "")
            if "gemini.google.com" in val or "accounts.google.com" in val:
                return val
    return ""


def _check_login_wall(elements: List[Dict[str, Any]]) -> None:
    doc_url = _find_gemini_doc_url(elements)
    has_edit = find_element(elements, roles=TEXT_INPUT_ROLES) is not None
    if not has_edit and (
        "accounts.google.com" in doc_url
        or find_element(elements, roles=NAV_CLICK_ROLES, labels=("Sign in", "Sign in to Gemini", "登录"))
    ):
        raise DelegateError(
            "Gemini desktop app appears signed out (Sign-in prompt detected). Sign in inside Gemini and retry.",
            code="GEMINI_LOGIN_REQUIRED",
            details={"url": doc_url},
        )


DISMISS_DIALOG_LABELS = ("Dismiss", "No thanks", "Not now", "Maybe later", "Got it", "关闭", "暂不", "知道了")


def _dismiss_promo_if_blocking(cua: CuaClient, pid: int, window_id: int, els: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Dismiss non-auth promo/location banners if they hide the Gemini composer."""
    if find_element(els, roles=TEXT_INPUT_ROLES) is not None:
        return els
    dismiss_btn = find_element(els, roles=BUTTON_ROLES, labels=DISMISS_DIALOG_LABELS)
    if not dismiss_btn:
        return els
    cua.click_token(pid, window_id, dismiss_btn["element_token"])
    time.sleep(0.7)
    st = cua.get_elements(pid, window_id, max_depth=25, max_elements=600, timeout_ms=10000)
    els2 = filter_gemini_web_elements(st["elements"])
    if find_element(els2, roles=TEXT_INPUT_ROLES) is None and not cua.strict_background:
        dismiss2 = find_element(els2, roles=BUTTON_ROLES, labels=DISMISS_DIALOG_LABELS)
        if dismiss2:
            cua.call(
                "click",
                {
                    "pid": pid,
                    "window_id": window_id,
                    "element_token": dismiss2["element_token"],
                    "delivery_mode": "foreground",
                },
            )
            time.sleep(0.7)
            st = cua.get_elements(pid, window_id, max_depth=25, max_elements=600, timeout_ms=10000)
            els2 = filter_gemini_web_elements(st["elements"])
    return els2


def _prepare_new_conversation_view(cua: CuaClient, pid: int, window_id: int) -> Tuple[bool, List[Dict[str, Any]]]:
    """
    Open a brand-new Gemini conversation with sidebar collapsed.
    Returns `(sidebar_was_open, filtered_elements)`.
    """
    _dismiss_open_menu_if_any(cua, pid, window_id)
    state = cua.get_elements(pid, window_id, max_depth=25, max_elements=600, timeout_ms=10000)
    els = filter_gemini_web_elements(state["elements"])
    _check_login_wall(els)
    els = _dismiss_promo_if_blocking(cua, pid, window_id, els)

    new_chat_btn = find_element(els, roles=NAV_CLICK_ROLES, labels=NEW_CHAT_LABELS)
    close_sb = find_element(els, roles=BUTTON_ROLES, labels=CLOSE_SIDEBAR_LABELS)
    sidebar_toggle = find_element(els, roles=BUTTON_ROLES, ids=SIDEBAR_TOGGLE_IDS, labels=SIDEBAR_TOGGLE_LABELS)
    sidebar_was_open = (
        close_sb is not None
        or new_chat_btn is not None
        or find_element(els, roles=OUTLINE_ROLES, labels=("Main actions menu",)) is not None
    )

    if new_chat_btn is None:
        if not sidebar_toggle:
            full = cua.get_elements(pid, window_id, max_depth=25, max_elements=600, timeout_ms=10000)
            els = filter_gemini_web_elements(full["elements"])
            sidebar_toggle = find_element(els, roles=BUTTON_ROLES, ids=SIDEBAR_TOGGLE_IDS, labels=SIDEBAR_TOGGLE_LABELS)
        if not sidebar_toggle:
            raise DelegateError(
                "Could not locate Gemini sidebar toggle / Main menu button.",
                code="UI_ELEMENT_MISSING",
            )
        cua.click_token(pid, window_id, sidebar_toggle["element_token"])
        for wait_sec in (0.75, 0.75):
            time.sleep(wait_sec)
            st2 = cua.get_elements(pid, window_id, max_depth=25, max_elements=600, timeout_ms=10000)
            els = filter_gemini_web_elements(st2["elements"])
            new_chat_btn = find_element(els, roles=NAV_CLICK_ROLES, labels=NEW_CHAT_LABELS)
            if new_chat_btn is not None:
                break

        if new_chat_btn is None and not cua.strict_background:
            sb_retry = find_element(els, roles=BUTTON_ROLES, ids=SIDEBAR_TOGGLE_IDS, labels=SIDEBAR_TOGGLE_LABELS)
            if sb_retry:
                cua.call(
                    "click",
                    {
                        "pid": pid,
                        "window_id": window_id,
                        "element_token": sb_retry["element_token"],
                        "delivery_mode": "foreground",
                    },
                )
                time.sleep(0.8)
                st2 = cua.get_elements(pid, window_id, max_depth=25, max_elements=600, timeout_ms=10000)
                els = filter_gemini_web_elements(st2["elements"])
                new_chat_btn = find_element(els, roles=NAV_CLICK_ROLES, labels=NEW_CHAT_LABELS)

    if not new_chat_btn:
        raise DelegateError(
            "Could not find 'New chat' / '发起新对话' button in Gemini sidebar.",
            code="NEW_CHAT_BTN_MISSING",
        )

    cua.click_token(pid, window_id, new_chat_btn["element_token"])
    time.sleep(0.8)

    # Collapse sidebar so the main composer / Task controls are clean and minimal
    st3 = cua.get_elements(pid, window_id, max_depth=25, max_elements=600, timeout_ms=10000)
    els3 = filter_gemini_web_elements(st3["elements"])
    sb_close = find_element(els3, roles=BUTTON_ROLES, labels=CLOSE_SIDEBAR_LABELS) or (
        find_element(els3, roles=BUTTON_ROLES, ids=SIDEBAR_TOGGLE_IDS)
        if find_element(els3, roles=NAV_CLICK_ROLES, labels=NEW_CHAT_LABELS)
        else None
    )
    if sb_close:
        cua.click_token(pid, window_id, sb_close["element_token"])
        time.sleep(0.6)
        st4 = cua.get_elements(pid, window_id, max_depth=25, max_elements=600, timeout_ms=10000)
        els3 = filter_gemini_web_elements(st4["elements"])

    return sidebar_was_open, els3


def _restore_sidebar(cua: CuaClient, pid: int, window_id: int, sidebar_was_open: bool) -> None:
    if not sidebar_was_open:
        return
    try:
        state = cua.get_elements(pid, window_id, max_depth=20, max_elements=300, timeout_ms=5000, retry_lazy=False)
        els = filter_gemini_web_elements(state["elements"])
        if find_element(els, roles=NAV_CLICK_ROLES, labels=NEW_CHAT_LABELS):
            return
        sb = find_element(els, roles=BUTTON_ROLES, ids=SIDEBAR_TOGGLE_IDS, labels=SIDEBAR_TOGGLE_LABELS)
        if sb:
            cua.click_token(pid, window_id, sb["element_token"])
    except Exception:
        pass


def _supports_task_mode(elements: List[Dict[str, Any]]) -> bool:
    return (
        find_element(elements, roles=BUTTON_ROLES, ids=TASK_MODE_IDS, labels=TASK_MODE_LABELS) is not None
        or find_folder_chip_button(elements) is not None
    )


def _enter_task_mode_and_folders(cua: CuaClient, pid: int, window_id: int, c_els: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    task_btn = find_element(c_els, roles=BUTTON_ROLES, ids=TASK_MODE_IDS, labels=TASK_MODE_LABELS)
    if not find_folder_chip_button(c_els):
        if not task_btn:
            raise DelegateError(
                "Task Mode ('任务' / 'Task') is not available on this Gemini desktop build.",
                code="TASK_MODE_BTN_MISSING",
            )
        cua.click_token(pid, window_id, task_btn["element_token"])
        time.sleep(0.5)
        refreshed = cua.get_elements(pid, window_id, max_depth=20, max_elements=300, timeout_ms=6000)
        c_els = filter_gemini_web_elements(refreshed["elements"])

    if not find_folder_chip_button(c_els):
        raise DelegateError(
            "Switched to Task Mode, but the Connected Folders button ('文件夹' / 'Folders') did not appear.",
            code="FOLDER_BTN_MISSING",
        )
    return c_els


def read_authorized_folders(cua: CuaClient, *, force_refresh: bool = False) -> List[Dict[str, str]]:
    if not force_refresh and FOLDERS_CACHE_FILE.exists():
        try:
            cached = json.loads(FOLDERS_CACHE_FILE.read_text(encoding="utf-8"))
            if time.time() - float(cached.get("updated_at", 0)) < FOLDERS_CACHE_TTL_SEC:
                return cached.get("folders", [])
        except Exception:
            pass

    pid, window_id, _ = cua.find_gemini_window(auto_launch=False)
    with dispatch_lock():
        sidebar_was_open = False
        try:
            sidebar_was_open, els = _prepare_new_conversation_view(cua, pid, window_id)
            if not _supports_task_mode(els):
                raise DelegateError(
                    "This Gemini desktop build does not expose Task Mode or Connected Folders yet "
                    "(Windows Gemini.exe runs in Chat Mode; pass --mode chat or omit --mode).",
                    code="CONNECTED_FOLDERS_UNAVAILABLE",
                )
            els = _enter_task_mode_and_folders(cua, pid, window_id, els)
            folder_btn = find_folder_chip_button(els)
            assert folder_btn is not None
            cua.click_token(pid, window_id, folder_btn["element_token"], allow_ax_25204=True)
            time.sleep(0.35)
            menu_state = cua.get_elements(pid, window_id, max_depth=20, max_elements=300, timeout_ms=6000)
            items = parse_folder_menu_items(filter_gemini_web_elements(menu_state["elements"]))
            clean = [{"name": it["name"], "path": it["path"], "resolved_path": it["resolved_path"]} for it in items]
            _write_cached_folders(clean)
            return clean
        finally:
            _dismiss_open_menu_if_any(cua, pid, window_id)
            _restore_sidebar(cua, pid, window_id, sidebar_was_open)


def _dispatch_task_mode_locked(
    cua: CuaClient,
    pid: int,
    window_id: int,
    els: List[Dict[str, Any]],
    *,
    job_id: str,
    prompt: str,
    effective_workdir: Path,
    extra_folders: List[Path],
    context_files: List[str],
    task_file: Path,
    final_result_file: Path,
    direct_edit: bool,
    allow_home: bool,
    caller: str,
    resolved_lang: str,
) -> Dict[str, Any]:
    els = _enter_task_mode_and_folders(cua, pid, window_id, els)
    required_paths: List[Path] = [effective_workdir, task_file.parent, final_result_file.parent] + [
        p.resolve() for p in extra_folders
    ]

    task_md = build_task_markdown(
        job_id=job_id,
        prompt=prompt,
        workdir=effective_workdir,
        result_file=final_result_file,
        context_files=context_files,
        direct_edit=direct_edit,
        caller=caller,
        lang=resolved_lang,
    )
    task_file.write_text(task_md, encoding="utf-8")
    short_prompt = build_dispatch_prompt(task_file, final_result_file, resolved_lang)

    folder_btn = find_folder_chip_button(els)
    assert folder_btn is not None
    cua.click_token(pid, window_id, folder_btn["element_token"], allow_ax_25204=True)
    time.sleep(0.35)
    menu_state = cua.get_elements(pid, window_id, max_depth=20, max_elements=300, timeout_ms=6000)
    live_items = parse_folder_menu_items(filter_gemini_web_elements(menu_state["elements"]))
    if not live_items:
        raise DelegateError("Could not read Connected Folders menu items from Gemini.", code="FOLDER_MENU_EMPTY")

    _write_cached_folders(
        [{"name": it["name"], "path": it["path"], "resolved_path": it["resolved_path"]} for it in live_items]
    )

    unique_needed: List[Dict[str, Any]] = []
    seen_resolved: set[str] = set()
    for rp in required_paths:
        matched = resolve_authorized_folder(rp, live_items, allow_home=allow_home)
        if matched["resolved_path"] not in seen_resolved:
            seen_resolved.add(matched["resolved_path"])
            unique_needed.append(matched)

    mounted_folders: List[Dict[str, str]] = []
    first = unique_needed[0]
    cua.click_token(pid, window_id, first["element_token"])
    mounted_folders.append({"name": first["name"], "path": first["path"], "resolved_path": first["resolved_path"]})
    time.sleep(0.4)

    for extra in unique_needed[1:]:
        st = cua.get_elements(pid, window_id, max_depth=20, max_elements=300, timeout_ms=6000)
        fbtn = find_folder_chip_button(filter_gemini_web_elements(st["elements"]))
        if not fbtn:
            raise DelegateError("Lost folder chip button while attaching extra folder.", code="FOLDER_CHIP_MISSING")
        cua.click_token(pid, window_id, fbtn["element_token"], allow_ax_25204=True)
        time.sleep(0.35)
        mst = cua.get_elements(pid, window_id, max_depth=20, max_elements=300, timeout_ms=6000)
        mitems = parse_folder_menu_items(filter_gemini_web_elements(mst["elements"]))
        target_item = next((m for m in mitems if m["resolved_path"] == extra["resolved_path"]), None)
        if not target_item:
            raise DelegateError(f"Extra folder disappeared from menu: {extra['path']}", code="EXTRA_FOLDER_MISSING")
        cua.click_token(pid, window_id, target_item["element_token"])
        mounted_folders.append(
            {"name": target_item["name"], "path": target_item["path"], "resolved_path": target_item["resolved_path"]}
        )
        time.sleep(0.4)

    input_method = cua.paste_into_element(
        pid,
        window_id,
        lambda items: find_element(items, roles=TEXT_INPUT_ROLES),
        short_prompt,
    )
    time.sleep(0.35)

    st_send = cua.get_elements(pid, window_id, max_depth=20, max_elements=300, timeout_ms=6000)
    send_els = filter_gemini_web_elements(st_send["elements"])
    send_btn = find_element(send_els, roles=BUTTON_ROLES, ids=SEND_BTN_IDS, labels=SEND_BTN_LABELS)
    if not send_btn:
        raise DelegateError("Inserted prompt, but submit button did not appear.", code="SEND_BTN_MISSING")
    cua.click_token(pid, window_id, send_btn["element_token"])
    time.sleep(1.2)

    st_after = cua.get_elements(pid, window_id, max_depth=18, max_elements=250, timeout_ms=6000)
    after_els = filter_gemini_web_elements(st_after["elements"])
    win_el = find_element(after_els, roles=WINDOW_ROLES)
    window_title = str((win_el or {}).get("title") or (win_el or {}).get("label") or st_after.get("window_title") or "")
    started = find_element(after_els, roles=BUTTON_ROLES, ids=STOP_BTN_IDS, labels=STOP_BTN_LABELS) is not None

    return {
        "mode": "task",
        "status": "running" if started else "dispatched",
        "mounted_folders": mounted_folders,
        "window_title": window_title,
        "input_method": input_method,
        "warnings": [],
    }


def _select_model_in_chat(cua: CuaClient, pid: int, window_id: int, els: List[Dict[str, Any]], model_query: str) -> Optional[str]:
    picker = find_element(els, roles=BUTTON_ROLES, label_contains=MODE_PICKER_CONTAINS)
    if not picker:
        return f"Mode picker button not found; kept default model instead of '{model_query}'."
    cua.click_token(pid, window_id, picker["element_token"])
    time.sleep(0.5)
    st_menu = cua.get_elements(pid, window_id, max_depth=22, max_elements=450, timeout_ms=6000)
    menu_els = filter_gemini_web_elements(st_menu["elements"])
    choice = find_element(menu_els, roles=RADIO_ROLES, label_contains=(model_query,))
    if not choice:
        _dismiss_open_menu_if_any(cua, pid, window_id)
        return f"Model '{model_query}' not found in mode picker menu; kept current model."
    cua.click_token(pid, window_id, choice["element_token"])
    time.sleep(0.4)
    return None


def _dispatch_chat_mode_locked(
    cua: CuaClient,
    pid: int,
    window_id: int,
    els: List[Dict[str, Any]],
    *,
    job_id: str,
    prompt: str,
    effective_workdir: Path,
    context_files: List[str],
    task_file: Path,
    direct_edit: bool,
    resolved_lang: str,
    temp_chat: bool,
    model: Optional[str],
) -> Dict[str, Any]:
    chat_prompt, warnings = build_chat_prompt(
        job_id=job_id,
        prompt=prompt,
        context_files=context_files,
        workdir=effective_workdir,
        direct_edit=direct_edit,
        lang=resolved_lang,
    )
    task_file.write_text(chat_prompt, encoding="utf-8")

    if temp_chat:
        tbtn = find_element(els, roles=BUTTON_ROLES, labels=TEMP_CHAT_LABELS)
        if tbtn:
            cua.click_token(pid, window_id, tbtn["element_token"])
            time.sleep(0.45)
            st_t = cua.get_elements(pid, window_id, max_depth=22, max_elements=450, timeout_ms=6000)
            els = filter_gemini_web_elements(st_t["elements"])
        else:
            warnings.append("Temporary chat toggle button not found on screen; continuing in standard chat.")

    if model:
        warn = _select_model_in_chat(cua, pid, window_id, els, model)
        if warn:
            warnings.append(warn)
        st_m = cua.get_elements(pid, window_id, max_depth=22, max_elements=450, timeout_ms=6000)
        els = filter_gemini_web_elements(st_m["elements"])

    input_method = cua.paste_into_element(
        pid,
        window_id,
        lambda items: find_element(items, roles=TEXT_INPUT_ROLES),
        chat_prompt,
    )
    time.sleep(0.4)

    st_send = cua.get_elements(pid, window_id, max_depth=22, max_elements=450, timeout_ms=6000)
    send_els = filter_gemini_web_elements(st_send["elements"])
    send_btn = find_element(
        send_els,
        roles=BUTTON_ROLES,
        ids=SEND_BTN_IDS,
        labels=SEND_BTN_LABELS,
        label_contains=("Send message", "Send prompt", "Submit"),
    )
    if send_btn:
        cua.click_token(pid, window_id, send_btn["element_token"])
    else:
        edit_el = find_element(send_els, roles=TEXT_INPUT_ROLES)
        if not edit_el:
            raise DelegateError("Lost prompt input box before submitting.", code="SEND_BTN_MISSING")
        center = _frame_center(edit_el)
        cua.press_key(
            pid,
            window_id,
            "return",
            token=edit_el.get("element_token"),
            x=center[0] if center else None,
            y=center[1] if center else None,
        )

    time.sleep(1.5)
    st_after = cua.get_elements(pid, window_id, max_depth=22, max_elements=450, timeout_ms=6000)
    after_els = filter_gemini_web_elements(st_after["elements"])
    chat_url = _find_gemini_doc_url(after_els)
    started = (
        find_element(
            after_els,
            roles=BUTTON_ROLES,
            ids=STOP_BTN_IDS,
            labels=STOP_BTN_LABELS,
            label_contains=("Stop response", "Stop responding", "Stop generating"),
        )
        is not None
    )
    window_title = str(st_after.get("window_title") or "")

    return {
        "mode": "chat",
        "status": "running" if started else "dispatched",
        "mounted_folders": [],
        "window_title": window_title,
        "chat_url": chat_url,
        "temp_chat": temp_chat,
        "input_method": input_method,
        "warnings": warnings,
    }


def dispatch_task(
    cua: CuaClient,
    *,
    prompt: str,
    workdir: Optional[Path],
    extra_folders: List[Path],
    context_files: List[str],
    result_file: Optional[Path],
    direct_edit: bool,
    allow_home: bool,
    caller: str,
    lang: str = "auto",
    mode: str = "auto",
    temp_chat: bool = False,
    model: Optional[str] = None,
    auto_launch: bool = True,
) -> Dict[str, Any]:
    resolved_lang = detect_prompt_lang(prompt, lang)
    cached_folders = _read_cached_folders()
    default_root = choose_default_handoff_root(cached_folders)
    effective_workdir = workdir.resolve() if workdir else default_root
    effective_workdir.mkdir(parents=True, exist_ok=True)

    job_id = make_job_id()
    is_dedicated_handoff = workdir is None or _same_path(effective_workdir, default_root)
    if is_dedicated_handoff:
        job_dir = effective_workdir / job_id
    else:
        job_dir = effective_workdir / ".gemini-handoff" / job_id
        ensure_git_local_exclude(effective_workdir, ".gemini-handoff/")

    job_dir.mkdir(parents=True, exist_ok=True)
    task_file = job_dir / "task.md"
    final_result_file = result_file.resolve() if result_file else (job_dir / "result.md")
    final_result_file.parent.mkdir(parents=True, exist_ok=True)

    pid, window_id, _ = cua.find_gemini_window(auto_launch=auto_launch)

    with dispatch_lock():
        sidebar_was_open = False
        try:
            sidebar_was_open, els = _prepare_new_conversation_view(cua, pid, window_id)
            has_task_mode = _supports_task_mode(els)

            if mode == "task" and not has_task_mode:
                raise DelegateError(
                    "Requested `--mode task`, but this Gemini desktop build has no Task Mode / Connected Folders button. "
                    "Use `--mode auto` or `--mode chat` on Windows Gemini.exe.",
                    code="TASK_MODE_BTN_MISSING",
                )

            use_task = has_task_mode and mode in ("auto", "task")
            if use_task:
                dispatch_res = _dispatch_task_mode_locked(
                    cua,
                    pid,
                    window_id,
                    els,
                    job_id=job_id,
                    prompt=prompt,
                    effective_workdir=effective_workdir,
                    extra_folders=extra_folders,
                    context_files=context_files,
                    task_file=task_file,
                    final_result_file=final_result_file,
                    direct_edit=direct_edit,
                    allow_home=allow_home,
                    caller=caller,
                    resolved_lang=resolved_lang,
                )
            else:
                dispatch_res = _dispatch_chat_mode_locked(
                    cua,
                    pid,
                    window_id,
                    els,
                    job_id=job_id,
                    prompt=prompt,
                    effective_workdir=effective_workdir,
                    context_files=context_files,
                    task_file=task_file,
                    direct_edit=direct_edit,
                    resolved_lang=resolved_lang,
                    temp_chat=temp_chat,
                    model=model,
                )
        finally:
            _dismiss_open_menu_if_any(cua, pid, window_id)
            _restore_sidebar(cua, pid, window_id, sidebar_was_open)

    meta: Dict[str, Any] = {
        "job_id": job_id,
        "mode": dispatch_res["mode"],
        "status": dispatch_res["status"],
        "caller": caller,
        "lang": resolved_lang,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_ts": time.time(),
        "pid": pid,
        "window_id": window_id,
        "workdir": str(effective_workdir),
        "job_dir": str(job_dir),
        "task_file": str(task_file),
        "result_file": str(final_result_file),
        "mounted_folders": dispatch_res["mounted_folders"],
        "direct_edit": direct_edit,
        "window_title": dispatch_res.get("window_title", ""),
        "chat_url": dispatch_res.get("chat_url", ""),
        "temp_chat": dispatch_res.get("temp_chat", False),
        "input_method": dispatch_res.get("input_method", ""),
        "warnings": dispatch_res.get("warnings", []),
        "sentinel": make_sentinel(job_id),
    }
    save_job(meta)
    return meta


# ---------------------------------------------------------------------------
# Chat Mode response extraction
# ---------------------------------------------------------------------------


def _extract_chat_id(url: str) -> Optional[str]:
    m = _CHAT_APP_ID_RE.search(url or "")
    return m.group(1) if m else None


def _extract_uia_reply_text(raw_state: Dict[str, Any], els: List[Dict[str, Any]], job_id: str) -> str:
    """Fallback extractor from UIA Text / observations when clipboard copy yields nothing."""
    ignored_prefixes = (
        "gemini is ai and can make mistakes",
        "you said ",
        "your privacy & gemini",
    )
    ignored_labels = {
        "gemini",
        "ask gemini",
        "enter a prompt for gemini",
        "where should we start?",
        "google gemini",
        "gemini said",
        "show thinking",
        "temporary chat",
        "conversation with gemini",
    }
    announcer_indices = {
        el.get("element_index")
        for el in els
        if "cdk-live-announcer" in str(el.get("label") or "").lower()
    }
    edit_el = find_element(els, roles=TEXT_INPUT_ROLES)
    edit_y = float((edit_el or {}).get("frame", {}).get("y", 10**9))

    # Find the last "Gemini said" boundary so we only collect the final assistant reply.
    start_pos = 0
    for idx, row in enumerate(els):
        if str(row.get("label") or "").strip().lower() in ("gemini said", "gemini 说"):
            start_pos = idx + 1

    candidates: List[str] = []
    for row in list(els[start_pos:]) + list(raw_state.get("observations") or []):
        role = str(row.get("role") or "")
        if role not in ("Text", "AXStaticText"):
            continue
        if row.get("parent_index") in announcer_indices:
            continue
        frame = row.get("frame") or {}
        if isinstance(frame, dict) and frame.get("y") is not None and float(frame["y"]) >= edit_y - 4:
            continue
        txt = str(row.get("label") or row.get("value") or "").strip()
        low = txt.lower()
        if not txt or low in ignored_labels or any(low.startswith(pref) for pref in ignored_prefixes):
            continue
        if job_id in txt:
            continue
        if txt not in candidates:
            candidates.append(txt)

    return "\n\n".join(candidates).strip()


def _try_harvest_chat_mode(meta: Dict[str, Any], cua: Optional[CuaClient] = None) -> Tuple[str, Optional[str], Optional[str]]:
    """
    Poll live Gemini window for a Chat Mode job and extract its finished answer into `result_file`.
    Returns `(new_status, harvest_method, ui_hint)`.
    """
    client = cua or CuaClient()
    job_id = meta["job_id"]
    elapsed = time.time() - float(meta.get("created_ts", time.time()))
    if elapsed < 2.0:
        return meta.get("status", "running"), None, "waiting_initial_turn"

    try:
        pid = meta.get("pid")
        wid = meta.get("window_id")
        if not pid or not wid:
            pid, wid, _ = client.find_gemini_window(auto_launch=False)
        else:
            try:
                raw_st = client.get_elements(int(pid), int(wid), max_depth=25, max_elements=600, timeout_ms=10000)
            except DelegateError:
                pid, wid, _ = client.find_gemini_window(auto_launch=False)
                raw_st = client.get_elements(pid, wid, max_depth=25, max_elements=600, timeout_ms=10000)
        if "raw_st" not in locals():
            raw_st = client.get_elements(int(pid), int(wid), max_depth=25, max_elements=600, timeout_ms=10000)
    except Exception as exc:
        return meta.get("status", "running"), None, f"ui_check_error: {exc}"

    els = filter_gemini_web_elements(raw_st.get("elements") or [])
    cur_url = _find_gemini_doc_url(els)
    expected_cid = _extract_chat_id(str(meta.get("chat_url") or ""))
    current_cid = _extract_chat_id(cur_url)
    if expected_cid and current_cid and expected_cid != current_cid:
        return meta.get("status", "running"), None, f"active_chat_mismatch:{current_cid}"

    stop_btn = find_element(
        els,
        roles=BUTTON_ROLES,
        ids=STOP_BTN_IDS,
        labels=STOP_BTN_LABELS,
        label_contains=("Stop response", "Stop responding", "Stop generating"),
    )
    if stop_btn is not None:
        return "running", None, "generating"

    def _find_response_copies(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        copy_btns = find_all_elements(
            items,
            roles=BUTTON_ROLES,
            labels=COPY_BTN_LABELS,
            label_contains=("Copy response", "Copy message", "Copy text"),
        )
        edit_el = find_element(items, roles=TEXT_INPUT_ROLES)
        edit_y = float((edit_el or {}).get("frame", {}).get("y", 10**9))
        return [
            b
            for b in copy_btns
            if "prompt" not in str(b.get("label") or "").lower()
            and float((b.get("frame") or {}).get("y", 0)) < edit_y
        ]

    response_copies = _find_response_copies(els)
    extracted = ""
    harvest_method: Optional[str] = None

    if response_copies:
        target_copy = response_copies[-1]
        probe = f"__GEMINI_DELEGATE_CLIP_PROBE_{job_id}__"
        with dispatch_lock():
            prior_clip = client.clipboard_read_text()
            try:
                client.clipboard_write_text(probe)
                client.click_token(int(pid), int(wid), target_copy["element_token"])
                time.sleep(0.45)
                copied = client.clipboard_read_text()
                if copied == probe and not client.strict_background:
                    # Background synthetic click did not trigger DOM clipboard handler; retry once with scoped foreground click.
                    st_fg = client.get_elements(int(pid), int(wid), max_depth=25, max_elements=600, timeout_ms=10000)
                    els_fg = filter_gemini_web_elements(st_fg.get("elements") or [])
                    fg_copies = _find_response_copies(els_fg)
                    if fg_copies:
                        client.call(
                            "click",
                            {
                                "pid": int(pid),
                                "window_id": int(wid),
                                "element_token": fg_copies[-1]["element_token"],
                                "delivery_mode": "foreground",
                            },
                        )
                        time.sleep(0.45)
                        copied = client.clipboard_read_text()
                if copied and copied != probe:
                    extracted = copied.strip()
                    harvest_method = "clipboard"
            except Exception:
                pass
            finally:
                if prior_clip is not None:
                    try:
                        client.clipboard_write_text(prior_clip)
                    except Exception:
                        pass

    if not extracted and elapsed >= 6.0 and response_copies:
        fallback = _extract_uia_reply_text(raw_st, els, job_id)
        if fallback:
            extracted = fallback
            harvest_method = "uia_text"

    if not extracted:
        return meta.get("status", "running"), None, "waiting_for_response_controls"

    result_path = Path(meta["result_file"])
    result_path.parent.mkdir(parents=True, exist_ok=True)
    final_text = extracted.rstrip()
    sentinel = make_sentinel(job_id)
    if sentinel not in final_text:
        final_text = f"{final_text}\n\n{sentinel}\n"
    else:
        final_text = f"{final_text}\n"
    result_path.write_text(final_text, encoding="utf-8")
    return "completed", harvest_method, "harvested"


# ---------------------------------------------------------------------------
# Lock-free / polling status, wait, read, doctor
# ---------------------------------------------------------------------------


def inspect_job_status(job_id: str, *, check_ui: bool = False, cua: Optional[CuaClient] = None) -> Dict[str, Any]:
    meta = load_job(job_id)
    result_path = Path(meta["result_file"])
    elapsed = round(time.time() - float(meta.get("created_ts", time.time())), 1)

    exists = result_path.exists()
    size = result_path.stat().st_size if exists else 0
    mtime = result_path.stat().st_mtime if exists else 0.0
    sentinel_found = False
    preview = ""

    if exists and size > 0:
        try:
            content = result_path.read_text(encoding="utf-8", errors="replace")
            sentinel_found = has_sentinel(content, job_id)
            preview = strip_sentinel(content, job_id)[:500]
        except Exception:
            pass

    status = meta.get("status", "running")
    if sentinel_found:
        status = "completed"
    elif exists and size > 0 and (time.time() - mtime) >= 20.0:
        status = "completed_no_sentinel"

    ui_hint: Optional[str] = None
    if status not in ("completed", "completed_no_sentinel") and meta.get("mode") == "chat":
        new_status, harvest_method, ui_hint = _try_harvest_chat_mode(meta, cua=cua)
        if new_status == "completed":
            status = "completed"
            meta["harvest_method"] = harvest_method
            exists = result_path.exists()
            size = result_path.stat().st_size if exists else 0
            if exists and size > 0:
                content = result_path.read_text(encoding="utf-8", errors="replace")
                sentinel_found = has_sentinel(content, job_id)
                preview = strip_sentinel(content, job_id)[:500]
    elif check_ui and status not in ("completed", "completed_no_sentinel"):
        try:
            client = cua or CuaClient()
            pid, window_id, _ = client.find_gemini_window(auto_launch=False)
            st = client.get_elements(
                pid,
                window_id,
                max_depth=10,
                max_elements=140,
                timeout_ms=4000,
                query="进行中|准备就绪|In progress|Ready|回答了|task.md|stop_button|Stop|Copy",
                retry_lazy=False,
            )
            labels = [str(e.get("label") or "") for e in filter_gemini_web_elements(st["elements"]) if e.get("label")]
            ui_hint = " | ".join(labels[:8])
        except Exception as exc:
            ui_hint = f"ui_check_error: {exc}"

    if status != meta.get("status") or (status.startswith("completed") and "completed_at" not in meta):
        meta["status"] = status
        if status.startswith("completed") and "completed_at" not in meta:
            meta["completed_at"] = datetime.now(timezone.utc).isoformat()
        save_job(meta)

    return {
        "job_id": job_id,
        "mode": meta.get("mode", "task"),
        "status": status,
        "caller": meta.get("caller"),
        "elapsed_sec": elapsed,
        "workdir": meta.get("workdir"),
        "task_file": meta.get("task_file"),
        "result_file": meta.get("result_file"),
        "mounted_folders": meta.get("mounted_folders", []),
        "result_exists": exists,
        "result_bytes": size,
        "sentinel_found": sentinel_found,
        "harvest_method": meta.get("harvest_method"),
        "warnings": meta.get("warnings", []),
        "preview": preview,
        "ui_hint": ui_hint,
    }


def wait_for_job(
    job_id: str,
    *,
    timeout_sec: float = 600.0,
    poll_interval: float = 5.0,
    cua: Optional[CuaClient] = None,
) -> Dict[str, Any]:
    deadline = time.monotonic() + timeout_sec
    while True:
        info = inspect_job_status(job_id, check_ui=False, cua=cua)
        if info["status"] in ("completed", "completed_no_sentinel"):
            return info
        if time.monotonic() >= deadline:
            info = inspect_job_status(job_id, check_ui=True, cua=cua)
            if info["status"] in ("completed", "completed_no_sentinel"):
                return info
            info["status"] = "timeout"
            meta = load_job(job_id)
            meta["status"] = "timeout"
            save_job(meta)
            return info
        time.sleep(max(1.0, poll_interval))


def read_job_result(job_id: str, cua: Optional[CuaClient] = None) -> Dict[str, Any]:
    info = inspect_job_status(job_id, check_ui=False, cua=cua)
    result_path = Path(info["result_file"])
    if not result_path.exists():
        raise DelegateError(
            f"Result file does not exist yet for job {job_id}: {result_path} (current status: {info['status']})",
            code="RESULT_NOT_READY",
            details=info,
        )
    raw = result_path.read_text(encoding="utf-8", errors="replace")
    info["content"] = strip_sentinel(raw, job_id)
    return info


def run_doctor(cua: CuaClient) -> Dict[str, Any]:
    next_steps: List[str] = []
    cached_folders = _read_cached_folders()
    app_path = find_gemini_app_path()
    report: Dict[str, Any] = {
        "version": __version__,
        "platform": sys.platform,
        "supported_modes": ["task", "chat"],
        "cua_driver_bin": cua.binary,
        "cua_driver_found": bool(cua.binary),
        "gemini_app_path": str(app_path) if app_path else None,
        "gemini_app_installed": app_path is not None and app_path.exists(),
        "default_handoff_root": str(choose_default_handoff_root(cached_folders)),
        "jobs_dir": str(JOBS_DIR),
        "lock_file": str(LOCK_FILE),
        "gemini_window": None,
        "cached_folders_count": len(cached_folders),
        "cached_folders": [f["path"] for f in cached_folders],
        "ok": False,
        "next_steps": next_steps,
    }

    if not cua.binary:
        if IS_WINDOWS:
            next_steps.append("Install cua-driver: irm https://cua.ai/driver/install.ps1 | iex  (or: uv tool install cua-driver)")
        else:
            next_steps.append("Install cua-driver: brew install --cask cuadriver  (or: curl -fsSL https://cua.ai/driver/install.sh | bash)")
            next_steps.append("Grant Accessibility permission: cua-driver permissions grant")

    if not report["gemini_app_installed"]:
        if IS_WINDOWS:
            next_steps.append("Install the native Google Gemini desktop app for Windows (expected under %LOCALAPPDATA%\\Google\\Gemini\\Gemini.exe).")
        else:
            next_steps.append("Install the native macOS Gemini app from https://gemini.google/mac")

    if cua.binary:
        try:
            pid, wid, win = cua.find_gemini_window(auto_launch=False)
            report["gemini_window"] = {
                "pid": pid,
                "window_id": wid,
                "title": win.get("title"),
                "app_name": win.get("app_name"),
                "minimized": win.get("minimized"),
                "bounds": win.get("bounds"),
                "on_current_space": win.get("on_current_space"),
                "is_on_screen": win.get("is_on_screen"),
            }
            report["ok"] = True
        except DelegateError as exc:
            report["error"] = str(exc)
            if IS_WINDOWS:
                next_steps.append(
                    f"Launch Gemini.exe (auto-launch happens automatically on `run`, or run Doctor after opening {app_path or 'Gemini.exe'})."
                )
            else:
                next_steps.append("Open /Applications/Gemini.app so its main window is available.")
                next_steps.append("If Accessibility permission is missing, run: cua-driver permissions grant")

    if report["ok"] and not IS_WINDOWS and not cached_folders:
        next_steps.append("Discover your pre-authorized Connected Folders: gemini-app-delegate folders --refresh")

    return report


# ---------------------------------------------------------------------------
# Lightweight Stdio MCP Server (--mcp) — Pure Python Stdlib, JSON-RPC 2.0
# ---------------------------------------------------------------------------

MCP_TOOLS = [
    {
        "name": "gemini_app_folders",
        "description": (
            "List pre-authorized Connected Folders in native Gemini desktop app (Task Mode, when available) "
            "and optionally check which least-privilege folder matches a target workdir."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "workdir": {"type": "string", "description": "Optional local path to resolve against authorized folders."},
                "refresh": {"type": "boolean", "description": "Force live UI refresh of Gemini folder menu.", "default": False},
                "allow_home": {"type": "boolean", "description": "Allow falling back to '~' if no narrower folder matches.", "default": False},
            },
        },
    },
    {
        "name": "gemini_app_delegate",
        "description": (
            "Delegate a task to native Gemini desktop app (macOS Task Mode or Windows Chat/Task dual-mode, separate Gemini quota). "
            "Runs background-first via cua-driver Accessibility/UIA. On Windows Gemini.exe without Task Mode, auto-falls back "
            "to Chat Mode, embeds UTF-8 context files, waits for completion, and harvests Markdown into result.md."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["prompt"],
            "properties": {
                "prompt": {"type": "string", "description": "Detailed task instructions for Gemini."},
                "workdir": {
                    "type": "string",
                    "description": "Local working directory. Omit to use the default handoff root.",
                },
                "extra_folders": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Optional extra pre-authorized folders to attach in Task Mode.",
                },
                "context_files": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Optional local file paths for Gemini to read (referenced in Task Mode, inlined in Chat Mode).",
                },
                "result_file": {"type": "string", "description": "Optional explicit output path for result.md."},
                "direct_edit": {
                    "type": "boolean",
                    "description": "If true, permits direct edits in Task Mode or requests patches in Chat Mode.",
                    "default": False,
                },
                "allow_home": {"type": "boolean", "default": False},
                "caller": {"type": "string", "description": "Calling agent/harness name (e.g. claude-code, codex, antigravity, cursor)."},
                "lang": {"type": "string", "enum": ["auto", "en", "zh"], "default": "auto"},
                "mode": {"type": "string", "enum": ["auto", "task", "chat"], "default": "auto"},
                "strict_background": {
                    "type": "boolean",
                    "description": "If true, refuse foreground escalation when cua-driver reports background_unavailable.",
                    "default": False,
                },
                "temp_chat": {
                    "type": "boolean",
                    "description": "If true in Chat Mode, enable Temporary Chat before sending.",
                    "default": False,
                },
                "model": {"type": "string", "description": "Optional model picker hint in Chat Mode (e.g. carbon, neon, hydrogen, auto)."},
                "auto_launch": {"type": "boolean", "description": "Auto-launch Gemini desktop app if not already open.", "default": True},
                "wait": {
                    "type": "boolean",
                    "description": "Wait for result.md before returning (default false for non-blocking async dispatch).",
                    "default": False,
                },
                "timeout_sec": {"type": "number", "default": 600},
            },
        },
    },
    {
        "name": "gemini_app_status",
        "description": "Check status of a delegated Gemini job (and harvest finished Chat Mode output).",
        "inputSchema": {
            "type": "object",
            "required": ["job_id"],
            "properties": {
                "job_id": {"type": "string"},
                "check_ui": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "gemini_app_wait",
        "description": "Wait until a delegated Gemini job writes result.md (or times out).",
        "inputSchema": {
            "type": "object",
            "required": ["job_id"],
            "properties": {
                "job_id": {"type": "string"},
                "timeout_sec": {"type": "number", "default": 600},
                "poll_interval": {"type": "number", "default": 5},
            },
        },
    },
    {
        "name": "gemini_app_read_result",
        "description": "Read the completed result.md and metadata for a delegated Gemini job.",
        "inputSchema": {
            "type": "object",
            "required": ["job_id"],
            "properties": {"job_id": {"type": "string"}},
        },
    },
    {
        "name": "gemini_app_jobs",
        "description": "List recent Gemini delegated jobs across all harnesses.",
        "inputSchema": {
            "type": "object",
            "properties": {"limit": {"type": "integer", "default": 20}},
        },
    },
    {
        "name": "gemini_app_doctor",
        "description": "Diagnose cua-driver, native Gemini desktop window availability, and supported modes.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]


def _handle_mcp_tool(name: str, args: Dict[str, Any]) -> Any:
    strict_bg = bool(args.get("strict_background", False))
    cua = CuaClient(strict_background=strict_bg)
    try:
        if name == "gemini_app_folders":
            folders = read_authorized_folders(cua, force_refresh=bool(args.get("refresh", False)))
            res: Dict[str, Any] = {"folders": folders}
            if args.get("workdir"):
                res["matched"] = resolve_authorized_folder(
                    expand_real_path(args["workdir"]),
                    folders,
                    allow_home=bool(args.get("allow_home", False)),
                )
            return res

        if name == "gemini_app_delegate":
            workdir = expand_real_path(args["workdir"]) if args.get("workdir") else None
            extra = [expand_real_path(p) for p in (args.get("extra_folders") or [])]
            result_file = expand_real_path(args["result_file"]) if args.get("result_file") else None
            meta = dispatch_task(
                cua,
                prompt=str(args["prompt"]),
                workdir=workdir,
                extra_folders=extra,
                context_files=list(args.get("context_files") or []),
                result_file=result_file,
                direct_edit=bool(args.get("direct_edit", False)),
                allow_home=bool(args.get("allow_home", False)),
                caller=detect_caller(args.get("caller")),
                lang=str(args.get("lang", "auto")),
                mode=str(args.get("mode", "auto")),
                temp_chat=bool(args.get("temp_chat", False)),
                model=str(args["model"]) if args.get("model") else None,
                auto_launch=bool(args.get("auto_launch", True)),
            )
            if args.get("wait", False):
                return wait_for_job(meta["job_id"], timeout_sec=float(args.get("timeout_sec", 600)), cua=cua)
            return meta

        if name == "gemini_app_status":
            return inspect_job_status(str(args["job_id"]), check_ui=bool(args.get("check_ui", False)), cua=cua)

        if name == "gemini_app_wait":
            return wait_for_job(
                str(args["job_id"]),
                timeout_sec=float(args.get("timeout_sec", 600)),
                poll_interval=float(args.get("poll_interval", 5)),
                cua=cua,
            )

        if name == "gemini_app_read_result":
            return read_job_result(str(args["job_id"]), cua=cua)

        if name == "gemini_app_jobs":
            return {"jobs": list_all_jobs(limit=int(args.get("limit", 20)))}

        if name == "gemini_app_doctor":
            return run_doctor(cua)

        raise DelegateError(f"Unknown MCP tool: {name}", code="UNKNOWN_TOOL")
    finally:
        cua.end_session()


def _mcp_write(msg: Dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def run_mcp_server() -> int:
    _configure_utf8_stdio()
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        req_id = req.get("id")
        method = req.get("method", "")
        params = req.get("params") or {}

        if method == "notifications/initialized":
            continue
        if method == "initialize":
            _mcp_write(
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "protocolVersion": params.get("protocolVersion", "2024-11-05"),
                        "capabilities": {"tools": {}},
                        "serverInfo": {"name": "gemini-app-delegate", "version": __version__},
                    },
                }
            )
            continue
        if method == "ping":
            _mcp_write({"jsonrpc": "2.0", "id": req_id, "result": {}})
            continue
        if method == "tools/list":
            _mcp_write({"jsonrpc": "2.0", "id": req_id, "result": {"tools": MCP_TOOLS}})
            continue
        if method == "tools/call":
            tool_name = params.get("name", "")
            tool_args = params.get("arguments") or {}
            try:
                result = _handle_mcp_tool(tool_name, tool_args)
                _mcp_write(
                    {
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": {
                            "content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False, indent=2)}],
                            "isError": False,
                        },
                    }
                )
            except Exception as exc:
                err_payload = (
                    {"error": str(exc), "code": exc.code, "details": exc.details}
                    if isinstance(exc, DelegateError)
                    else {"error": str(exc), "code": "INTERNAL_ERROR"}
                )
                _mcp_write(
                    {
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": {
                            "content": [{"type": "text", "text": json.dumps(err_payload, ensure_ascii=False, indent=2)}],
                            "isError": True,
                        },
                    }
                )
            continue

        if req_id is not None:
            _mcp_write(
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "error": {"code": -32601, "message": f"Method not found: {method}"},
                }
            )
    return 0


# ---------------------------------------------------------------------------
# CLI Entrypoint
# ---------------------------------------------------------------------------


def _emit(data: Any) -> None:
    if isinstance(data, str):
        print(data)
    else:
        print(json.dumps(data, ensure_ascii=False, indent=2))


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="gemini-app-delegate",
        description="CLI & MCP bridge to native Gemini desktop app (macOS Task Mode & Windows dual-mode).",
    )
    p.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    p.add_argument("--mcp", action="store_true", help="Run as a stdio JSON-RPC MCP server.")
    sub = p.add_subparsers(dest="cmd")

    p_doc = sub.add_parser("doctor", help="Check cua-driver, Gemini window, and folder cache.")
    p_doc.add_argument("--json", action="store_true")

    p_fol = sub.add_parser("folders", help="List pre-authorized Connected Folders in Gemini (Task Mode).")
    p_fol.add_argument("--workdir", help="Resolve which pre-authorized folder matches this path.")
    p_fol.add_argument("--refresh", action="store_true", help="Force live UI refresh from Gemini.")
    p_fol.add_argument("--allow-home", action="store_true", help="Allow matching '~' if no narrower folder fits.")
    p_fol.add_argument("--json", action="store_true")

    p_run = sub.add_parser("run", help="Dispatch a task to native Gemini desktop app.")
    p_run.add_argument("--prompt", help="Task prompt text (use '-' to read stdin).")
    p_run.add_argument("--prompt-file", help="Path to a file containing the task prompt.")
    p_run.add_argument("--workdir", help="Working directory.")
    p_run.add_argument("--folder", action="append", default=[], help="Extra pre-authorized folder(s) to mount (Task Mode).")
    p_run.add_argument("--context-file", action="append", default=[], help="Reference file(s) for Gemini to read.")
    p_run.add_argument("--result-file", help="Explicit output result.md path.")
    p_run.add_argument("--direct", action="store_true", help="Allow direct edits in Task Mode or request patches in Chat Mode.")
    p_run.add_argument("--allow-home", action="store_true", help="Explicitly permit mounting '~' in Task Mode if needed.")
    p_run.add_argument("--caller", help="Calling agent/harness label (claude-code, codex, antigravity, cursor, etc.).")
    p_run.add_argument("--lang", choices=("auto", "en", "zh"), default="auto", help="Task prompt template language.")
    p_run.add_argument(
        "--mode",
        choices=("auto", "task", "chat"),
        default="auto",
        help="Execution mode: auto (Task Mode if supported, else Chat Mode), task, or chat.",
    )
    p_run.add_argument(
        "--strict-background",
        action="store_true",
        help="Refuse foreground escalation if cua-driver returns background_unavailable.",
    )
    p_run.add_argument(
        "--temp-chat",
        action="store_true",
        help="Enable Temporary Chat in Chat Mode before dispatching.",
    )
    p_run.add_argument("--model", help="Optional model name hint in Chat Mode picker (e.g. carbon, neon, hydrogen, auto).")
    p_run.add_argument(
        "--no-auto-launch",
        dest="auto_launch",
        action="store_false",
        default=True,
        help="Do not auto-launch Gemini desktop app if closed.",
    )
    wait_grp = p_run.add_mutually_exclusive_group()
    wait_grp.add_argument("--wait", dest="wait", action="store_true", default=True, help="Wait for completion (default).")
    wait_grp.add_argument("--no-wait", dest="wait", action="store_false", help="Return immediately with job_id.")
    p_run.add_argument("--timeout", type=float, default=600.0, help="Wait timeout in seconds (default: 600).")
    p_run.add_argument("--poll-interval", type=float, default=5.0, help="Poll interval in seconds (default: 5).")
    p_run.add_argument("--json", action="store_true")

    p_st = sub.add_parser("status", help="Inspect status of a delegated job.")
    p_st.add_argument("job_id")
    p_st.add_argument("--check-ui", action="store_true", help="Also peek Gemini UI text read-only.")
    p_st.add_argument("--json", action="store_true")

    p_wt = sub.add_parser("wait", help="Wait for a previously dispatched job to finish.")
    p_wt.add_argument("job_id")
    p_wt.add_argument("--timeout", type=float, default=600.0)
    p_wt.add_argument("--poll-interval", type=float, default=5.0)
    p_wt.add_argument("--json", action="store_true")

    p_rd = sub.add_parser("read", help="Read result.md of a completed job.")
    p_rd.add_argument("job_id")
    p_rd.add_argument("--json", action="store_true")

    p_jb = sub.add_parser("jobs", help="List recent delegated jobs across all harnesses.")
    p_jb.add_argument("--limit", type=int, default=20)
    p_jb.add_argument("--json", action="store_true")

    return p


def main(argv: Optional[List[str]] = None) -> int:
    _configure_utf8_stdio()
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.mcp:
        return run_mcp_server()

    if not args.cmd:
        parser.print_help()
        return 2

    strict_bg = bool(getattr(args, "strict_background", False))
    cua = CuaClient(strict_background=strict_bg)
    try:
        if args.cmd == "doctor":
            res = run_doctor(cua)
            _emit(res)
            return 0 if res.get("ok") else 1

        if args.cmd == "folders":
            folders = read_authorized_folders(cua, force_refresh=args.refresh)
            out: Dict[str, Any] = {"folders": folders}
            if args.workdir:
                out["matched"] = resolve_authorized_folder(
                    expand_real_path(args.workdir),
                    folders,
                    allow_home=args.allow_home,
                )
            _emit(out)
            return 0

        if args.cmd == "run":
            prompt_text = ""
            if args.prompt_file:
                prompt_text = Path(args.prompt_file).expanduser().read_text(encoding="utf-8")
            elif args.prompt == "-":
                prompt_text = sys.stdin.read()
            elif args.prompt:
                prompt_text = args.prompt
            else:
                raise DelegateError("Provide --prompt, --prompt-file, or --prompt - (stdin).", code="MISSING_PROMPT")

            workdir = expand_real_path(args.workdir) if args.workdir else None
            extras = [expand_real_path(f) for f in args.folder]
            res_file = expand_real_path(args.result_file) if args.result_file else None
            meta = dispatch_task(
                cua,
                prompt=prompt_text,
                workdir=workdir,
                extra_folders=extras,
                context_files=args.context_file,
                result_file=res_file,
                direct_edit=args.direct,
                allow_home=args.allow_home,
                caller=detect_caller(args.caller),
                lang=args.lang,
                mode=args.mode,
                temp_chat=args.temp_chat,
                model=args.model,
                auto_launch=args.auto_launch,
            )
            if not args.wait:
                _emit(meta)
                return 0
            final = wait_for_job(meta["job_id"], timeout_sec=args.timeout, poll_interval=args.poll_interval, cua=cua)
            _emit(final)
            return 0 if final["status"].startswith("completed") else 1

        if args.cmd == "status":
            _emit(inspect_job_status(args.job_id, check_ui=args.check_ui, cua=cua))
            return 0

        if args.cmd == "wait":
            final = wait_for_job(args.job_id, timeout_sec=args.timeout, poll_interval=args.poll_interval, cua=cua)
            _emit(final)
            return 0 if final["status"].startswith("completed") else 1

        if args.cmd == "read":
            res = read_job_result(args.job_id, cua=cua)
            _emit(res if args.json else res["content"])
            return 0

        if args.cmd == "jobs":
            _emit({"jobs": list_all_jobs(limit=args.limit)})
            return 0

    except DelegateError as exc:
        err = {"ok": False, "code": exc.code, "error": str(exc), "details": exc.details}
        print(json.dumps(err, ensure_ascii=False, indent=2), file=sys.stderr)
        return 1
    finally:
        cua.end_session()
    return 0


if __name__ == "__main__":
    sys.exit(main())
