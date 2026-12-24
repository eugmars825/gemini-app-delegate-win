import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { HeroCanvas } from "./components/HeroCanvas";
import { HandoffDiagram } from "./components/HandoffDiagram";
import { CheckIcon, CloseIcon, CopyIcon, DownloadIcon, MenuIcon, MoonIcon, SunIcon } from "./components/Icons";

type Theme = "dark" | "light";
const spring = { type: "spring" as const, stiffness: 450, damping: 36, mass: 0.8 };

const MODES = {
  chat: {
    label: "Windows Chat Mode",
    rows: [
      ["Binary target", "%LOCALAPPDATA%\\Google\\Gemini\\Gemini.exe"],
      ["Auto-detection (--mode auto)", "Detects Electron chat interface and runs chat mode cleanly"],
      ["--context-file handling", "Inlines UTF-8 files (up to 48 KB total; skips binaries)"],
      ["Focus policy", "Background-first UIA; scoped foreground fallback for Copy"],
      ["Result capture", "Clicks Copy -> clipboard (UIA fallback) -> result.md"],
      ["Cross-process locking", "msvcrt.locking (dispatch.lock)"],
    ],
  },
  task: {
    label: "macOS Task Mode",
    rows: [
      ["Binary target", "/Applications/Gemini.app"],
      ["Auto-detection (--mode auto)", "Uses native Task Mode + pre-authorized Connected Folders"],
      ["--context-file handling", "Passed via file references inside mounted folders"],
      ["Focus policy", "100% delivery_mode=\"background\" across macOS Spaces"],
      ["Result capture", "Written by Gemini directly to result.md"],
      ["Cross-process locking", "fcntl.flock (dispatch.lock)"],
    ],
  },
};

const INSTALL_TABS = {
  win: {
    label: "Windows PowerShell",
    code: `# Option A: Run installer script from v0.2.2 Windows Release zip
.\\scripts\\install-windows.ps1

# Option B: Install directly via uv
uv tool install git+https://github.com/eugmars825/gemini-app-delegate-win.git

# Verify setup
gemini-app-delegate doctor`,
  },
  mac: {
    label: "macOS",
    code: `tar -xzf gemini-app-delegate-macos-v0.2.2.tar.gz
cd gemini-app-delegate-macos-v0.2.2
./scripts/install-macos.sh --install-cua

# Or install via Homebrew + uv
brew install --cask cuadriver
cua-driver permissions grant
uv tool install git+https://github.com/eugmars825/gemini-app-delegate-win.git`,
  },
  npm: {
    label: "npm Package",
    code: `# Requires Python 3.9+ on PATH
npm install -g @eugmars825/gemini-app-delegate-win --registry=https://npm.pkg.github.com
gemini-app-delegate --version`,
  },
  mcp: {
    label: "MCP Config",
    code: `{
  "mcpServers": {
    "gemini-app-delegate": {
      "command": "gemini-app-delegate",
      "args": ["--mcp"]
    }
  }
}`,
  },
};

const DOWNLOADS = [
  { name: "gemini-app-delegate-windows-v0.2.2.zip", meta: "41.4 KB | Windows bundle", url: "https://github.com/eugmars825/gemini-app-delegate-win/releases/download/v0.2.2/gemini-app-delegate-windows-v0.2.2.zip" },
  { name: "gemini-app-delegate-macos-v0.2.2.tar.gz", meta: "37.8 KB | macOS bundle", url: "https://github.com/eugmars825/gemini-app-delegate-win/releases/download/v0.2.2/gemini-app-delegate-macos-v0.2.2.tar.gz" },
  { name: "gemini_app_delegate-0.2.2-py3-none-any.whl", meta: "32.5 KB | Python wheel", url: "https://github.com/eugmars825/gemini-app-delegate-win/releases/download/v0.2.2/gemini_app_delegate-0.2.2-py3-none-any.whl" },
  { name: "SHA256SUMS.txt", meta: "Checksums for all v0.2.2 archives", url: "https://github.com/eugmars825/gemini-app-delegate-win/releases/download/v0.2.2/SHA256SUMS.txt" },
];

export function App() {
  const [theme, setTheme] = useState<Theme>(() =>
    typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark"
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mode, setMode] = useState<"chat" | "task">("chat");
  const [modelHint, setModelHint] = useState("auto");
  const [tempChat, setTempChat] = useState(true);
  const [includeContext, setIncludeContext] = useState(true);
  const [noWait, setNoWait] = useState(false);
  const [installKey, setInstallKey] = useState<keyof typeof INSTALL_TABS>("win");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const menuRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem("gad-site-theme", theme); } catch {}
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mobileOpen) { setMobileOpen(false); menuRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const builtCmd = [
    "gemini-app-delegate run",
    `--mode ${mode}`,
    modelHint !== "auto" ? `--model ${modelHint}` : null,
    tempChat && mode === "chat" ? "--temp-chat" : null,
    includeContext ? "--context-file README.md" : null,
    noWait ? "--no-wait" : null,
    '--prompt "Audit the architecture and propose minimal fixes"',
  ].filter(Boolean).join(" ");

  const copyText = async (key: string, value: string) => {
    try { await navigator.clipboard.writeText(value); } catch {}
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
  };

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="site-header">
        <div className="f2-container header-inner">
          <a href="#top" className="brand-link">
            <span className="dual-rail-mark" aria-hidden="true"><span /><span /></span>
            <span>gemini-app-delegate-win</span>
          </a>
          <nav className="desktop-nav" aria-label="Primary navigation">
            <a className="nav-link" href="#modes">Dual Modes</a>
            <a className="nav-link" href="#composer">CLI Composer</a>
            <a className="nav-link" href="#install">Install v0.2.2</a>
          </nav>
          <div className="header-actions">
            <button type="button" className="ctrl-btn" data-theme-toggle aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}>
              {theme === "dark" ? <SunIcon size={18} /> : <MoonIcon size={18} />}
              <span className="theme-label">{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
            <button ref={menuRef} type="button" className="ctrl-btn mobile-menu-btn" data-mobile-menu aria-label="Toggle navigation menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen((o) => !o)}>
              {mobileOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
            </button>
          </div>
        </div>
        <AnimatePresence>
          {mobileOpen && (
            <motion.nav className="mobile-drawer" aria-label="Mobile navigation" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
              <a href="#modes" onClick={() => setMobileOpen(false)}>Dual Modes</a>
              <a href="#composer" onClick={() => setMobileOpen(false)}>CLI Composer</a>
              <a href="#install" onClick={() => setMobileOpen(false)}>Install v0.2.2</a>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main id="main-content">
        <section id="top" className="hero-section">
          <div className="f2-container f2-grid-12">
            <div className="hero-copy-col">
              <h1 className="hero-title">Automate the native Gemini desktop app via CLI and MCP</h1>
              <p className="hero-lede">
                Use your existing Google Gemini desktop subscription on Windows (Gemini.exe) and macOS (Gemini.app) as an automated worker for Antigravity, Codex, Cursor, or shell scripts. No OAuth token extraction and no cookie scraping.
              </p>
              <div className="hero-cta">
                <a className="btn-primary" href="#install">Install v0.2.2</a>
                <a className="btn-secondary" href="https://github.com/eugmars825/gemini-app-delegate-win">GitHub Repo</a>
              </div>
              <div className="hero-facts tabular-nums">
                <span>7 stdio MCP tools</span>
                <span>Quota fallback hook</span>
                <span>MITNC-1.0 / MIT upstream</span>
              </div>
            </div>
            <div className="hero-stage-col">
              <HeroCanvas theme={theme} mode={mode} />
            </div>
          </div>
        </section>

        <section id="modes" className="band band-alt">
          <div className="f2-container">
            <div className="section-head">
              <h2 className="section-title">Dual-Mode Architecture</h2>
              <p className="section-desc">
                Switches cleanly between Windows Chat Mode and macOS Task Mode via standard OS Accessibility automation (cua-driver) and sentinel-tracked handoff files.
              </p>
            </div>
            <div className="tab-track" role="tablist" aria-label="Operating system mode">
              {(["chat", "task"] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} className="tab-btn" onClick={() => setMode(m)}>
                  {mode === m && <motion.span layoutId="gad-mode-pill" className="tab-pill" transition={spring} />}
                  <span className="tab-label">{MODES[m].label}</span>
                </button>
              ))}
            </div>
            <div className="compare-wrap">
              <table className="compare-table">
                <thead>
                  <tr><th scope="col">Capability</th><th scope="col">{MODES[mode].label}</th></tr>
                </thead>
                <tbody>
                  {MODES[mode].rows.map(([k, v]) => (
                    <tr key={k}><td><strong>{k}</strong></td><td>{v}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <HandoffDiagram />
          </div>
        </section>

        <section id="composer" className="band">
          <div className="f2-container">
            <div className="section-head">
              <h2 className="section-title">Interactive CLI Command Composer</h2>
              <p className="section-desc">Toggle real flags supported by gemini-app-delegate run and copy the generated command.</p>
            </div>
            <div className="composer-card">
              <div className="composer-row">
                <div>
                  <span className="field-lbl">MODEL HINT</span>
                  <div className="tab-track" role="tablist" aria-label="Model hint">
                    {["auto", "carbon", "neon", "hydrogen"].map((h) => (
                      <button key={h} type="button" role="tab" aria-selected={modelHint === h} className="tab-btn" onClick={() => setModelHint(h)}>
                        {modelHint === h && <motion.span layoutId="gad-model-pill" className="tab-pill" transition={spring} />}
                        <span className="tab-label">{h}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" className="toggle-pill" aria-pressed={tempChat} onClick={() => setTempChat((v) => !v)}>
                  <span>--temp-chat: {tempChat ? "On" : "Off"}</span>
                </button>
                <button type="button" className="toggle-pill" aria-pressed={includeContext} onClick={() => setIncludeContext((v) => !v)}>
                  <span>--context-file: {includeContext ? "On" : "Off"}</span>
                </button>
                <button type="button" className="toggle-pill" aria-pressed={noWait} onClick={() => setNoWait((v) => !v)}>
                  <span>--no-wait: {noWait ? "On" : "Off"}</span>
                </button>
              </div>
              <div className="code-panel">
                <div className="code-head">
                  <span>Generated Command</span>
                  <button type="button" className="ctrl-btn" data-copy-btn onClick={() => copyText("cli", builtCmd)}>
                    {copiedKey === "cli" ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                    <span>{copiedKey === "cli" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <pre className="code-body"><code>{builtCmd}</code></pre>
              </div>
            </div>
          </div>
        </section>

        <section id="install" className="band band-alt">
          <div className="f2-container">
            <div className="section-head">
              <h2 className="section-title">Install & Release v0.2.2</h2>
              <p className="section-desc">Choose a setup method or download verified release archives directly from GitHub Releases.</p>
            </div>
            <div className="tab-track" role="tablist" aria-label="Install methods">
              {(Object.keys(INSTALL_TABS) as Array<keyof typeof INSTALL_TABS>).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={installKey === k} className="tab-btn" onClick={() => setInstallKey(k)}>
                  {installKey === k && <motion.span layoutId="gad-inst-pill" className="tab-pill" transition={spring} />}
                  <span className="tab-label">{INSTALL_TABS[k].label}</span>
                </button>
              ))}
            </div>
            <div className="f2-grid-12 install-grid">
              <div className="install-main">
                <div className="code-panel">
                  <div className="code-head">
                    <span>{INSTALL_TABS[installKey].label}</span>
                    <button type="button" className="ctrl-btn" onClick={() => copyText("inst", INSTALL_TABS[installKey].code)}>
                      {copiedKey === "inst" ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                      <span>{copiedKey === "inst" ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="code-body"><code>{INSTALL_TABS[installKey].code}</code></pre>
                </div>
              </div>
              <div className="install-side">
                {DOWNLOADS.map((d) => (
                  <div key={d.name} className="dl-row">
                    <div>
                      <div className="dl-name">{d.name}</div>
                      <div className="dl-sub tabular-nums">{d.meta}</div>
                    </div>
                    <a className="btn-secondary" href={d.url}><DownloadIcon size={16} /><span>Get</span></a>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="f2-container footer-inner">
          <div>
            Port & additions licensed under{" "}
            <a className="inline-link" href="https://github.com/eugmars825/gemini-app-delegate-win/blob/main/LICENSE">MITNC-1.0</a>.{" "}
            Upstream <a className="inline-link" href="https://github.com/monkey-sking/gemini-app-delegate">monkey-sking/gemini-app-delegate</a>{" "}
            remains under the <a className="inline-link" href="https://github.com/eugmars825/gemini-app-delegate-win/blob/main/LICENSE-MIT">MIT License</a>.
          </div>
          <div className="footer-links">
            <a className="inline-link" href="https://eugmars825.github.io/">All Projects</a>
            <a className="inline-link" href="https://github.com/eugmars825/gemini-app-delegate-win">GitHub Repo</a>
            <a className="inline-link" href="https://eugmars825.github.io/robots.txt">robots.txt</a>
          </div>
        </div>
      </footer>
    </>
  );
}
