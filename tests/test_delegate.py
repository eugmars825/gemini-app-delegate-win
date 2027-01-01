#!/usr/bin/env python3
"""Unit tests and public-repo hygiene guardrails for gemini-app-delegate."""

import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = REPO_ROOT / "src"
sys.path.insert(0, str(SRC_DIR))

from gemini_app_delegate import cli as gad  # noqa: E402


class TestFolderResolution(unittest.TestCase):
    def setUp(self):
        self.home = Path.home().resolve()
        self.authorized = [
            {"name": "user", "path": "~"},
            {"name": "dev", "path": "~/dev"},
            {"name": "my-app", "path": "~/dev/my-app"},
            {"name": "Downloads", "path": "~/Downloads"},
            {"name": "Applications", "path": "/Applications"},
        ]

    def test_picks_narrowest_subfolder(self):
        target = self.home / "dev" / "my-app" / "docs" / "design"
        matched = gad.resolve_authorized_folder(target, self.authorized)
        self.assertEqual(matched["name"], "my-app")

    def test_falls_back_to_parent_when_sibling(self):
        target = self.home / "dev" / "other-project"
        matched = gad.resolve_authorized_folder(target, self.authorized)
        self.assertEqual(matched["name"], "dev")

    def test_refuses_home_by_default(self):
        target = self.home / "unlisted-folder"
        with self.assertRaises(gad.DelegateError) as ctx:
            gad.resolve_authorized_folder(target, self.authorized, allow_home=False)
        self.assertEqual(ctx.exception.code, "HOME_MOUNT_REFUSED")

    def test_allows_home_when_explicit(self):
        target = self.home / "unlisted-folder"
        matched = gad.resolve_authorized_folder(target, self.authorized, allow_home=True)
        self.assertEqual(matched["name"], "user")

    def test_rejects_outside_path(self):
        with self.assertRaises(gad.DelegateError) as ctx:
            gad.resolve_authorized_folder(Path("/var/tmp/not-authorized"), self.authorized)
        self.assertEqual(ctx.exception.code, "FOLDER_NOT_AUTHORIZED")

    def test_choose_default_handoff_prefers_authorized_non_home_root(self):
        orig = os.environ.pop("GEMINI_DELEGATE_HANDOFF_DIR", None)
        try:
            picked = gad.choose_default_handoff_root([{"name": "Downloads", "path": "~/Downloads"}])
            self.assertEqual(picked, (self.home / "Downloads" / "gemini-handoff").resolve())
        finally:
            if orig is not None:
                os.environ["GEMINI_DELEGATE_HANDOFF_DIR"] = orig


class TestGitExcludeSentinelAndLang(unittest.TestCase):
    def test_git_local_exclude_is_idempotent_and_leaves_gitignore_untouched(self):
        with tempfile.TemporaryDirectory() as td:
            repo = Path(td)
            subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
            self.assertFalse((repo / ".gitignore").exists())
            self.assertTrue(gad.ensure_git_local_exclude(repo, ".gemini-handoff/"))
            self.assertFalse(gad.ensure_git_local_exclude(repo, ".gemini-handoff/"))
            self.assertFalse((repo / ".gitignore").exists())
            excl = (repo / ".git" / "info" / "exclude").read_text(encoding="utf-8")
            self.assertEqual(excl.splitlines().count(".gemini-handoff/"), 1)

    def test_sentinel_roundtrip(self):
        jid = "gem-20261209-120000-abcdef"
        body = "# Report\n\nAll good.\n\n" + gad.make_sentinel(jid) + "\n"
        self.assertTrue(gad.has_sentinel(body, jid))
        self.assertFalse(gad.has_sentinel(body, "gem-other"))
        stripped = gad.strip_sentinel(body, jid)
        self.assertNotIn("GEMINI_DELEGATE_DONE", stripped)
        self.assertIn("All good.", stripped)

    def test_bilingual_prompt_detection(self):
        self.assertEqual(gad.detect_prompt_lang("Audit this repository"), "en")
        self.assertEqual(gad.detect_prompt_lang("帮我调研这份文档"), "zh")
        self.assertEqual(gad.detect_prompt_lang("帮我调研", "en"), "en")


class TestMenuParsingAndLock(unittest.TestCase):
    def test_parse_folder_menu_items(self):
        elements = [
            {"role": "AXMenu", "element_token": "s1:20"},
            {"role": "AXMenuItem", "title": "my-app", "value": "~/dev/my-app", "enabled": True, "element_token": "s1:36"},
            {"role": "AXMenuItem", "title": "Add new folder...", "value": "", "enabled": True, "element_token": "s1:49"},
            {"role": "AXMenuItem", "title": "disabled", "value": "~/Desktop", "enabled": False, "element_token": "s1:50"},
        ]
        items = gad.parse_folder_menu_items(elements)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["name"], "my-app")
        self.assertEqual(items[0]["element_token"], "s1:36")

    def test_find_element_role_only_and_english_labels(self):
        elements = [
            {"role": "AXMenu", "element_token": "s1:1"},
            {"role": "AXButton", "label": "Task", "element_token": "s1:2"},
            {"role": "AXButton", "label": "Folders", "element_token": "s1:3"},
            {"role": "AXButton", "label": "Submit", "element_token": "s1:4"},
        ]
        self.assertEqual(gad.find_element(elements, roles=("AXMenu",))["element_token"], "s1:1")
        self.assertEqual(gad.find_element(elements, roles=("AXButton",), labels=gad.TASK_MODE_LABELS)["element_token"], "s1:2")
        self.assertEqual(gad.find_folder_chip_button(elements)["element_token"], "s1:3")
        self.assertEqual(gad.find_element(elements, roles=("AXButton",), labels=gad.SEND_BTN_LABELS)["element_token"], "s1:4")

    def test_dispatch_lock_serializes_callers(self):
        order = []
        with tempfile.TemporaryDirectory() as td:
            orig_cache, orig_lock = gad.CACHE_DIR, gad.LOCK_FILE
            try:
                gad.CACHE_DIR = Path(td)
                gad.LOCK_FILE = Path(td) / "dispatch.lock"

                def worker(tag, hold):
                    with gad.dispatch_lock(timeout_sec=5):
                        order.append(f"enter:{tag}")
                        time.sleep(hold)
                        order.append(f"exit:{tag}")

                t1 = threading.Thread(target=worker, args=("A", 0.3))
                t2 = threading.Thread(target=worker, args=("B", 0.05))
                t1.start()
                time.sleep(0.05)
                t2.start()
                t1.join()
                t2.join()
            finally:
                gad.CACHE_DIR, gad.LOCK_FILE = orig_cache, orig_lock
        self.assertEqual(order, ["enter:A", "exit:A", "enter:B", "exit:B"])


class TestWindowsPortFeatures(unittest.TestCase):
    def test_windows_drive_and_unc_folder_parsing_and_matching(self):
        elements = [
            {"role": "Menu", "element_token": "s1:20"},
            {"role": "MenuItem", "title": "Projects", "value": r"C:\Projects", "enabled": True, "element_token": "s1:31"},
            {"role": "MenuItem", "title": "my-app", "value": r"C:\Projects\my-app", "enabled": True, "element_token": "s1:32"},
            {"role": "MenuItem", "title": "Share", "value": r"\\fileserver\team", "enabled": True, "element_token": "s1:33"},
        ]
        items = gad.parse_folder_menu_items(elements)
        self.assertEqual(len(items), 3)
        self.assertEqual(items[1]["path"], r"C:\Projects\my-app")
        self.assertEqual(items[2]["path"], r"\\fileserver\team")

        if gad.IS_WINDOWS:
            matched = gad.resolve_authorized_folder(Path(r"C:\Projects\my-app\src"), items)
            self.assertEqual(matched["name"], "my-app")

    def test_electron_top_bar_filtered_out(self):
        elements = [
            {"element_index": 0, "role": "Button", "label": "Minimize"},
            {"element_index": 3, "role": "Document", "label": "Google Gemini", "value": "https://gemini.google.com/u/3/app"},
            {"element_index": 7, "role": "Button", "label": "Main menu", "parent_index": 3, "element_token": "s1:7"},
            {"element_index": 33, "role": "Document", "label": "top_bar", "value": "app://bundle/src/top_bar/top_bar.html"},
            {"element_index": 35, "role": "Button", "label": "Main menu", "parent_index": 33, "element_token": "s1:35"},
        ]
        filtered = gad.filter_gemini_web_elements(elements)
        indices = [e["element_index"] for e in filtered]
        self.assertIn(7, indices)
        self.assertNotIn(33, indices)
        self.assertNotIn(35, indices)
        btn = gad.find_element(filtered, roles=gad.BUTTON_ROLES, labels=gad.SIDEBAR_TOGGLE_LABELS)
        self.assertEqual(btn["element_token"], "s1:7")

    def test_window_selection_supports_windows_and_macos_bounds(self):
        client = gad.CuaClient(binary="dummy-cua")
        windows = [
            {"pid": 1, "window_id": 10, "app_name": "Gemini.exe", "bounds": {"x": 0, "y": 0, "width": 80, "height": 40}},
            {"pid": 1, "window_id": 11, "app_name": "Gemini.exe", "bounds": {"x": 100, "y": 100, "width": 900, "height": 700}},
            {"pid": 2, "window_id": 12, "app_name": "Gemini.app", "bounds": {"w": 500, "h": 400}},
        ]
        pid, wid, _ = client._select_gemini_window(windows)
        self.assertEqual((pid, wid), (1, 11))

    def test_background_unavailable_escalation_and_strict_mode(self):
        calls = []

        def fake_run(cmd, **kwargs):
            payload = json.loads(kwargs["input"]) if gad.IS_WINDOWS else json.loads(cmd[-1])
            calls.append(payload.get("delivery_mode"))
            if payload.get("delivery_mode") == "background":
                return subprocess.CompletedProcess(
                    cmd,
                    1,
                    stdout=json.dumps({"code": "background_unavailable", "message": "needs foreground"}),
                    stderr="",
                )
            return subprocess.CompletedProcess(cmd, 0, stdout=json.dumps({"effect": "confirmed"}), stderr="")

        orig_run = gad.subprocess.run
        try:
            gad.subprocess.run = fake_run  # type: ignore[assignment]
            client = gad.CuaClient(binary="dummy-cua", strict_background=False)
            client.binary = "dummy-cua"
            res = client.click_token(1, 2, "s1:7")
            self.assertEqual(res["effect"], "confirmed")
            self.assertEqual(calls, ["background", "foreground"])

            calls.clear()
            strict_client = gad.CuaClient(binary="dummy-cua", strict_background=True)
            strict_client.binary = "dummy-cua"
            with self.assertRaises(gad.DelegateError) as ctx:
                strict_client.click_token(1, 2, "s1:7")
            self.assertEqual(ctx.exception.code, "BACKGROUND_UNAVAILABLE")
            self.assertEqual(calls, ["background"])
        finally:
            gad.subprocess.run = orig_run  # type: ignore[assignment]

    def test_build_chat_prompt_inlines_utf8_and_skips_binary(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            txt_file = root / "notes.md"
            txt_file.write_text("Hello Windows Gemini", encoding="utf-8")
            bin_file = root / "blob.bin"
            bin_file.write_bytes(b"\x00\x01\x02\x03binary")

            prompt_text, warnings = gad.build_chat_prompt(
                job_id="gem-test-1",
                prompt="Summarize these notes",
                context_files=[str(txt_file), str(bin_file)],
                workdir=root,
                direct_edit=True,
                lang="en",
            )
            self.assertIn("Hello Windows Gemini", prompt_text)
            self.assertIn("gem-test-1", prompt_text)
            self.assertEqual(len(warnings), 2)
            self.assertTrue(any("binary" in w.lower() for w in warnings))
            self.assertTrue(any("direct" in w.lower() for w in warnings))

    def test_windows_clipboard_paste_uses_press_key_with_modifiers(self):
        target = {"element_token": "s1:99", "frame": {"x": 10, "y": 10, "w": 200, "h": 40}}
        prompt = "line1\nline2"
        with tempfile.TemporaryDirectory() as cache, \
                patch.object(gad, "IS_WINDOWS", True), \
                patch.object(gad, "IS_MACOS", False), \
                patch.object(gad, "CACHE_DIR", Path(cache)), \
                patch.object(gad.time, "sleep"):
            client = gad.CuaClient(binary="dummy-cua")
            with patch.object(client, "get_elements", return_value={"elements": [target]}), \
                    patch.object(client, "clipboard_read_text", return_value="previous"), \
                    patch.object(client, "clipboard_write_text") as write, \
                    patch.object(client, "call") as call:
                method = client.paste_into_element(100, 200, lambda items: target, prompt)
                self.assertEqual(method, "clipboard_paste")
                call.assert_called_once_with("press_key", {
                    "pid": 100, "window_id": 200, "key": "v", "modifiers": ["ctrl"],
                    "x": 110.0, "y": 30.0, "delivery_mode": "foreground",
                }, timeout=20.0)
                self.assertEqual([c.args[0] for c in write.call_args_list], [prompt, "previous"])

    def test_macos_paste_into_element_uses_background_type_text_for_long_prompts(self):
        calls = []

        def fake_call(self, tool, args=None, *, timeout=25.0):
            calls.append((tool, dict(args or {})))
            if tool == "get_window_state":
                return {
                    "elements": [
                        {
                            "role": "AXTextArea",
                            "element_token": "s1:99",
                            "frame": {"x": 10, "y": 10, "w": 200, "h": 40},
                        }
                    ]
                }
            return {"effect": "confirmed"}

        orig_is_mac = gad.IS_MACOS
        orig_is_win = gad.IS_WINDOWS
        orig_call = gad.CuaClient.call
        try:
            gad.IS_MACOS = True
            gad.IS_WINDOWS = False
            gad.CuaClient.call = fake_call  # type: ignore[method-assign]
            client = gad.CuaClient(binary="dummy-cua")
            client.binary = "dummy-cua"
            long_prompt = "line1\nline2\n" + ("x" * 250)
            method = client.paste_into_element(
                100,
                200,
                lambda items: gad.find_element(items, roles=gad.TEXT_INPUT_ROLES),
                long_prompt,
            )
            self.assertEqual(method, "type_text")
            self.assertEqual(calls[-1][0], "type_text")
            self.assertEqual(calls[-1][1]["delivery_mode"], "background")
        finally:
            gad.IS_MACOS = orig_is_mac
            gad.IS_WINDOWS = orig_is_win
            gad.CuaClient.call = orig_call  # type: ignore[method-assign]


class TestQuotaFallbackHook(unittest.TestCase):
    def setUp(self):
        hooks_dir = REPO_ROOT / "hooks"
        if str(hooks_dir) not in sys.path:
            sys.path.insert(0, str(hooks_dir))
        import quota_fallback  # type: ignore[import-not-found]

        self.qf = quota_fallback

    def _run_hook(self, td: str, payload: dict):
        orig_plugin_data = os.environ.get("PLUGIN_DATA")
        os.environ["PLUGIN_DATA"] = td
        try:
            return self.qf.dispatch_hook(payload)
        finally:
            if orig_plugin_data is None:
                os.environ.pop("PLUGIN_DATA", None)
            else:
                os.environ["PLUGIN_DATA"] = orig_plugin_data

    def test_pre_invocation_passthrough_when_inactive_or_non_zero_invocation(self):
        with tempfile.TemporaryDirectory() as td:
            res0 = self._run_hook(
                td,
                {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "Fix the bug"},
            )
            self.assertEqual(res0, {})

            # Enable fallback, then verify invocationNum=1 still passes through as {}
            self._run_hook(
                td,
                {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "!gemini on 45"},
            )
            res1 = self._run_hook(
                td,
                {"hookEventName": "PreInvocation", "invocationNum": 1, "lastUserInput": "Fix the bug"},
            )
            self.assertEqual(res1, {})

    def test_manual_controls_and_strict_protojson_shape(self):
        with tempfile.TemporaryDirectory() as td:
            on_res = self._run_hook(
                td,
                {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "!gemini on 45"},
            )
            self.assertEqual(set(on_res.keys()), {"injectSteps", "terminationBehavior"})
            self.assertEqual(on_res["terminationBehavior"], "terminate")
            md = on_res["injectSteps"][0]["systemMessage"]["metadata"]["user_markdown"]
            self.assertIn("45 minutes", md)

            st_res = self._run_hook(
                td,
                {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "!gemini status"},
            )
            self.assertEqual(st_res["terminationBehavior"], "terminate")
            self.assertIn("Active", st_res["injectSteps"][0]["systemMessage"]["metadata"]["user_markdown"])

            off_prompt_res = self._run_hook(
                td,
                {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "!anti Explain this error"},
            )
            self.assertEqual(off_prompt_res, {})

            # After `!anti <prompt>`, fallback is disabled so regular prompt passes through
            after_res = self._run_hook(
                td,
                {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "Normal prompt"},
            )
            self.assertEqual(after_res, {})

            # Bare `!anti` also returns inline confirmation
            bare_off = self._run_hook(
                td,
                {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "!anti"},
            )
            self.assertEqual(bare_off["terminationBehavior"], "terminate")
            self.assertIn("Antigravity", bare_off["injectSteps"][0]["systemMessage"]["metadata"]["user_markdown"])

    def test_stop_quota_error_and_gemini_last_recovery(self):
        with tempfile.TemporaryDirectory() as td:
            orig_run = self.qf.subprocess.run
            seen_cmds = []

            def fake_run(cmd, **kwargs):
                seen_cmds.append(cmd)
                if "run" in cmd and "--no-wait" in cmd:
                    return subprocess.CompletedProcess(
                        cmd,
                        0,
                        stdout=json.dumps({"job_id": "gem-hook-1", "result_file": str(Path(td) / "res.md")}),
                        stderr="",
                    )
                if "run" in cmd:
                    return subprocess.CompletedProcess(
                        cmd,
                        0,
                        stdout=json.dumps({"job_id": "gem-hook-2", "result_file": str(Path(td) / "res2.md")}),
                        stderr="",
                    )
                if "wait" in cmd:
                    return subprocess.CompletedProcess(cmd, 0, stdout=json.dumps({"status": "completed"}), stderr="")
                if "read" in cmd:
                    return subprocess.CompletedProcess(cmd, 0, stdout="Recovered Answer\n", stderr="")
                return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

            try:
                self.qf.subprocess.run = fake_run  # type: ignore[assignment]
                # Non-quota Stop does nothing
                stop_ok = self._run_hook(
                    td,
                    {"hookEventName": "Stop", "terminationReason": "NO_TOOL_CALL", "lastUserInput": "hello"},
                )
                self.assertEqual(stop_ok, {})
                self.assertEqual(seen_cmds, [])

                # 429 quota Stop activates fallback & auto-dispatches --no-wait
                stop_quota = self._run_hook(
                    td,
                    {
                        "hookEventName": "Stop",
                        "terminationReason": "ERROR",
                        "error": "HTTP 429 RESOURCE_EXHAUSTED: quota exceeded",
                        "conversationId": "conv-1",
                        "lastUserInput": "Summarize DuckDB WAL",
                    },
                )
                self.assertEqual(stop_quota, {})
                self.assertEqual(len(seen_cmds), 1)
                self.assertIn("--no-wait", seen_cmds[0])

                # `!gemini-last` fetches pending job inline and clears pending_job_id
                last_res = self._run_hook(
                    td,
                    {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "!gemini-last"},
                )
                self.assertEqual(last_res["terminationBehavior"], "terminate")
                self.assertIn("Recovered Answer", last_res["injectSteps"][0]["systemMessage"]["metadata"]["user_markdown"])

                # Active sticky fallback intercepts next normal prompt directly
                next_res = self._run_hook(
                    td,
                    {"hookEventName": "PreInvocation", "invocationNum": 0, "lastUserInput": "Next question"},
                )
                self.assertEqual(next_res["terminationBehavior"], "terminate")
                self.assertIn("Recovered Answer", next_res["injectSteps"][0]["systemMessage"]["metadata"]["user_markdown"])
            finally:
                self.qf.subprocess.run = orig_run  # type: ignore[assignment]


class TestPackageManifestsAndNodeShim(unittest.TestCase):
    def test_manifests_parse_and_versions_match(self):
        pkg = json.loads((REPO_ROOT / "package.json").read_text(encoding="utf-8"))
        plugin = json.loads((REPO_ROOT / "plugin.json").read_text(encoding="utf-8"))
        mcp = json.loads((REPO_ROOT / "mcp_config.json").read_text(encoding="utf-8"))
        hooks = json.loads((REPO_ROOT / "hooks.json").read_text(encoding="utf-8"))
        hooks_mac = json.loads((REPO_ROOT / "hooks" / "hooks.macos.json").read_text(encoding="utf-8"))

        self.assertEqual(pkg["version"], gad.__version__)
        self.assertEqual(plugin["version"], gad.__version__)
        self.assertEqual(pkg["name"], "@eugmars825/gemini-app-delegate-win")
        self.assertEqual(pkg["publishConfig"]["registry"], "https://npm.pkg.github.com")
        self.assertIn("gemini-app-delegate", mcp["mcpServers"])
        self.assertIn("gemini-app-quota-fallback", hooks)
        self.assertEqual(
            hooks_mac["gemini-app-quota-fallback"]["PreInvocation"][0]["command"],
            "python3 hooks/quota_fallback.py",
        )
        self.assertTrue((REPO_ROOT / "scripts" / "install-macos.sh").is_file())
        self.assertTrue((REPO_ROOT / "scripts" / "install-windows.ps1").is_file())
        root_readmes = sorted(p.name for p in REPO_ROOT.glob("README*"))
        self.assertEqual(root_readmes, ["README.md"])

    def test_node_cli_shim_version(self):
        import shutil

        node_bin = shutil.which("node")
        if not node_bin:
            self.skipTest("node not installed on PATH")
        proc = subprocess.run(
            [node_bin, str(REPO_ROOT / "bin" / "gemini-app-delegate.js"), "--version"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=15,
            check=True,
        )
        self.assertIn(gad.__version__, proc.stdout)


class TestMcpProtocolAndRepoHygiene(unittest.TestCase):
    def test_mcp_initialize_and_tools_list(self):
        reqs = [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
        ]
        stdin_data = "\n".join(json.dumps(r) for r in reqs) + "\n"
        env = dict(os.environ, PYTHONPATH=str(SRC_DIR))
        proc = subprocess.run(
            [sys.executable, "-m", "gemini_app_delegate.cli", "--mcp"],
            input=stdin_data,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=10,
            check=True,
            env=env,
        )
        lines = [json.loads(line) for line in proc.stdout.strip().splitlines() if line.strip()]
        self.assertEqual(len(lines), 2)
        self.assertEqual(lines[0]["result"]["serverInfo"]["name"], "gemini-app-delegate")
        tool_names = [t["name"] for t in lines[1]["result"]["tools"]]
        self.assertIn("gemini_app_delegate", tool_names)
        self.assertIn("gemini_app_folders", tool_names)

    def test_no_hardcoded_personal_paths_in_repo(self):
        mac_user_re = re.compile(r"/Users/[a-zA-Z0-9._-]+/")
        win_user_re = re.compile(r"[A-Za-z]:[/\\]Users[/\\][a-zA-Z0-9._-]+[/\\]")
        email_re = re.compile(r"[a-zA-Z0-9._%+-]+@(?!users\.noreply\.github\.com|example\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
        for path in REPO_ROOT.rglob("*"):
            if not path.is_file():
                continue
            if any(p in (".git", "__pycache__", "dist", "build", ".venv") or p.endswith(".egg-info") for p in path.parts):
                continue
            if path == Path(__file__).resolve():
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            self.assertIsNone(mac_user_re.search(text), f"Hardcoded macOS user path found in {path}")
            self.assertIsNone(win_user_re.search(text), f"Hardcoded Windows user path found in {path}")
            self.assertIsNone(email_re.search(text), f"Personal email found in {path}")


if __name__ == "__main__":
    unittest.main()
