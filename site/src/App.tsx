import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BlindStage, type BlindState } from "./components/BlindStage";
import { BracketCorners, CrosshairMarks, DoubleRule } from "./components/EditorialChrome";
import { HandoffDiagram } from "./components/HandoffDiagram";
import {
  CheckIcon,
  ClockIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  GridIcon,
  LayersIcon,
  MenuIcon,
  MoonIcon,
  SunIcon,
} from "./components/Icons";
import { ScreenshotShowcase } from "./components/ScreenshotShowcase";
import { JG_DAY_RAMP, JG_SPRING, mixHex } from "./theme/jalousieGloam";

type Theme = "dark" | "light";
type DockSection = "top" | "screenshots" | "modes" | "install";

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

const FALLBACK_COMMANDS = [
  ["!gemini <prompt>", "Send one prompt to Gemini.exe and display the reply inline"],
  ["!gemini-temp <prompt>", "Send one prompt in Temporary Chat and display the reply inline"],
  ["!gemini on [minutes]", "Turn on sticky fallback mode (default 30 min)"],
  ["!gemini status", "Check remaining fallback time and pending auto-dispatched job"],
  ["!gemini-last", "Fetch the reply from the turn that first hit the quota limit"],
  ["!anti", "Turn off fallback mode and switch back to Antigravity"],
];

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
  {
    name: "gemini-app-delegate-windows-v0.2.2.zip",
    meta: "41.4 KB | Windows bundle",
    url: "https://github.com/eugmars825/gemini-app-delegate-win/releases/download/v0.2.2/gemini-app-delegate-windows-v0.2.2.zip",
  },
  {
    name: "gemini-app-delegate-macos-v0.2.2.tar.gz",
    meta: "37.8 KB | macOS bundle",
    url: "https://github.com/eugmars825/gemini-app-delegate-win/releases/download/v0.2.2/gemini-app-delegate-macos-v0.2.2.tar.gz",
  },
  {
    name: "gemini_app_delegate-0.2.2-py3-none-any.whl",
    meta: "32.5 KB | Python wheel",
    url: "https://github.com/eugmars825/gemini-app-delegate-win/releases/download/v0.2.2/gemini_app_delegate-0.2.2-py3-none-any.whl",
  },
  {
    name: "SHA256SUMS.txt",
    meta: "Checksums for all v0.2.2 archives",
    url: "https://github.com/eugmars825/gemini-app-delegate-win/releases/download/v0.2.2/SHA256SUMS.txt",
  },
];

const DOCK_ITEMS: Array<{ id: DockSection; label: string; href: string }> = [
  { id: "top", label: "Now", href: "#top" },
  { id: "screenshots", label: "Screens", href: "#screenshots" },
  { id: "modes", label: "Modes", href: "#modes" },
  { id: "install", label: "Install", href: "#install" },
];

const ACTIVE_FALLBACK_BAR = 21;

function sampleRamp(t: number): string {
  const scaled = Math.max(0, Math.min(1, t)) * (JG_DAY_RAMP.length - 1);
  const lo = Math.floor(scaled);
  const hi = Math.min(JG_DAY_RAMP.length - 1, lo + 1);
  return mixHex(JG_DAY_RAMP[lo], JG_DAY_RAMP[hi], scaled - lo);
}

export function App() {
  const [theme, setTheme] = useState<Theme>(() =>
    typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "light"
      ? "light"
      : "dark"
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeDock, setActiveDock] = useState<DockSection>("top");
  const [mode, setMode] = useState<"chat" | "task">("chat");
  const [modelHint, setModelHint] = useState("auto");
  const [tempChat, setTempChat] = useState(true);
  const [includeContext, setIncludeContext] = useState(true);
  const [noWait, setNoWait] = useState(false);
  const [installKey, setInstallKey] = useState<keyof typeof INSTALL_TABS>("win");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [blindState, setBlindState] = useState<BlindState>({
    slotIndex: 9,
    clockText: "09:30",
    status: "Morning chat",
    progress: 0,
  });
  const menuRef = useRef<HTMLButtonElement>(null);

  const fallbackBars = useMemo(
    () =>
      Array.from({ length: 52 }, (_, i) => {
        const t = i / 51;
        const top = sampleRamp(Math.min(1, t * 0.85));
        const mid = sampleRamp(Math.max(0, 0.5 - Math.abs(t - 0.5) * 0.9));
        const bottom = sampleRamp(Math.min(1, (1 - t) * 0.9));
        return {
          index: i,
          background: `linear-gradient(180deg, ${top} 0%, ${mid} 50%, ${bottom} 100%)`,
        };
      }),
    []
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("gad-site-theme", theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mobileOpen) {
        setMobileOpen(false);
        menuRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  useEffect(() => {
    const sectionIds: DockSection[] = ["top", "screenshots", "modes", "install"];
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveDock(visible[0].target.id as DockSection);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.1, 0.35, 0.65] }
    );
    elements.forEach((el) => io.observe(el));

    const onHash = () => {
      const hash = window.location.hash.replace("#", "") as DockSection;
      if (sectionIds.includes(hash)) setActiveDock(hash);
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      io.disconnect();
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  const builtCmd = [
    "gemini-app-delegate run",
    `--mode ${mode}`,
    modelHint !== "auto" ? `--model ${modelHint}` : null,
    tempChat && mode === "chat" ? "--temp-chat" : null,
    includeContext ? "--context-file README.md" : null,
    noWait ? "--no-wait" : null,
    '--prompt "Audit the architecture and propose minimal fixes"',
  ]
    .filter(Boolean)
    .join(" ");

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {}
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
  };

  const renderDockIcon = (id: DockSection) => {
    if (id === "top") return <ClockIcon size={18} />;
    if (id === "screenshots") return <GridIcon size={18} />;
    if (id === "modes") return <LayersIcon size={18} />;
    return <DownloadIcon size={18} />;
  };

  return (
    <>
      <BlindStage onStateChange={setBlindState} />
      <div className="site-chrome-layer">
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <header className="site-header">
          <div className="f2-container header-inner">
            <a href="#top" className="brand-link">
              <img
                src="./media/icon.png"
                alt="gemini-app-delegate-win app icon"
                width={36}
                height={36}
                fetchPriority="high"
                className="brand-icon"
              />
              <span className="brand-name">gemini-app-delegate-win</span>
              <span className="brand-role" aria-hidden="true">CLI · MCP · FALLBACK</span>
            </a>
            <nav className="desktop-nav" aria-label="Primary navigation">
              <a className="nav-link" href="#top">Now</a>
              <a className="nav-link" href="#screenshots">Screens</a>
              <a className="nav-link" href="#modes">Dual Modes</a>
              <a className="nav-link" href="#composer">CLI Composer</a>
              <a className="nav-link" href="#install">Install v0.2.2</a>
            </nav>
            <div className="header-actions">
              <div className="scroll-blind-hud" data-scroll-hud aria-hidden="true">
                <span className="scroll-blind-hud-text tabular-nums">
                  {blindState.clockText} · {blindState.status}
                </span>
                <span className="scroll-blind-hud-track">
                  <span
                    className="scroll-blind-hud-fill"
                    style={{ width: `${Math.round(blindState.progress * 100)}%` }}
                  />
                </span>
              </div>
              <button
                type="button"
                className="bracket-btn header-theme-btn"
                data-theme-toggle
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              >
                <BracketCorners />
                {theme === "dark" ? <SunIcon size={16} /> : <MoonIcon size={16} />}
                <span className="theme-label">{theme === "dark" ? "Light" : "Dark"}</span>
              </button>
              <button
                ref={menuRef}
                type="button"
                className="bracket-btn bracket-icon-btn mobile-menu-btn"
                data-mobile-menu
                aria-label="Toggle navigation menu"
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen((o) => !o)}
              >
                <BracketCorners />
                {mobileOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
              </button>
            </div>
          </div>
          <AnimatePresence>
            {mobileOpen && (
              <motion.nav
                className="mobile-drawer"
                aria-label="Mobile navigation"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
              >
                <a href="#top" onClick={() => setMobileOpen(false)}>Now</a>
                <a href="#screenshots" onClick={() => setMobileOpen(false)}>Screens</a>
                <a href="#modes" onClick={() => setMobileOpen(false)}>Dual Modes</a>
                <a href="#composer" onClick={() => setMobileOpen(false)}>CLI Composer</a>
                <a href="#install" onClick={() => setMobileOpen(false)}>Install v0.2.2</a>
              </motion.nav>
            )}
          </AnimatePresence>
        </header>

        <main id="main-content">
          <section id="top" className="hero-section">
            <div className="hero-scrim" aria-hidden="true" />
            <div className="hero-mobile-window" aria-hidden="true" />

            <div className="hero-content-shell">
              <div className="f2-container hero-main-row">
                <div className="hero-primary-col">
                  <div className="hero-identity-lockup">
                    <img
                      src="./media/icon.png"
                      alt="gemini-app-delegate-win rounded desktop app icon"
                      width={64}
                      height={64}
                      fetchPriority="high"
                      className="hero-icon"
                    />
                    <div className="hero-spec-pair tabular-nums">
                      <span>Windows Gemini.exe · macOS Gemini.app</span>
                      <span>Release v0.2.2</span>
                    </div>
                  </div>

                  <h1 className="hero-title">Automate the native Gemini desktop app via CLI and MCP.</h1>

                  <div className="hero-cta">
                    <a className="btn-primary" href="#install">Install v0.2.2</a>
                    <a className="bracket-btn" href="https://github.com/eugmars825/gemini-app-delegate-win">
                      <BracketCorners />
                      <span>GitHub Repo</span>
                    </a>
                  </div>
                </div>
              </div>

              <div className="f2-container hero-bottom-bar">
                <a className="hero-preview-dock" href="#screenshots">
                  <span className="hero-preview-label">Active views</span>
                  <img
                    src="./media/01-cli-doctor.png"
                    alt="Preview of gemini-app-delegate doctor screenshot"
                    width={148}
                    height={93}
                    className="hero-preview-thumb"
                  />
                  <span className="hero-preview-meta tabular-nums">01 CLI Doctor / 04 Views</span>
                </a>

                <div className="hero-descriptor-col">
                  <p className="hero-descriptor">
                    Use your existing Google Gemini desktop subscription as an automated CLI, 7-tool stdio MCP server, and quota-fallback bridge. No OAuth extraction. No cookies.
                  </p>
                  <a className="bracket-btn" href="#screenshots">
                    <BracketCorners />
                    <span>Scroll down</span>
                  </a>
                </div>
              </div>
            </div>
          </section>

          <ScreenshotShowcase />

          <section id="modes" className="band">
            <div className="f2-container">
              <div className="ed-chapter-head">
                <div className="ed-chapter-title-col">
                  <span className="ed-kicker">[ 02 / DUAL MODES ]</span>
                  <h2 className="section-title">Dual-Mode Architecture</h2>
                </div>
                <p className="section-desc">
                  Switches cleanly between Windows Chat Mode and macOS Task Mode via standard OS Accessibility automation (cua-driver) and sentinel-tracked handoff files.
                </p>
              </div>

              <div className="tab-track tab-track-grid-2" role="tablist" aria-label="Operating system mode">
                {(["chat", "task"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    className="tab-btn"
                    onClick={() => setMode(m)}
                  >
                    {mode === m && (
                      <motion.span layoutId="gad-mode-pill" className="tab-pill" transition={JG_SPRING} />
                    )}
                    <span className="tab-label">{MODES[m].label}</span>
                  </button>
                ))}
              </div>

              <div className="compare-wrap ed-crosshair-box">
                <CrosshairMarks />
                <table className="compare-table">
                  <thead>
                    <tr>
                      <th scope="col">Capability</th>
                      <th scope="col">{MODES[mode].label}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MODES[mode].rows.map(([k, v]) => (
                      <tr key={k}>
                        <td><strong>{k}</strong></td>
                        <td>{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <DoubleRule className="modes-rule" />

              <HandoffDiagram />
            </div>
          </section>

          <section id="composer" className="band band-alt">
            <div className="f2-container">
              <div className="ed-chapter-head">
                <div className="ed-chapter-title-col">
                  <span className="ed-kicker">[ 04 / COMPOSER ]</span>
                  <h2 className="section-title">Interactive CLI Command Composer</h2>
                </div>
                <p className="section-desc">
                  Toggle real flags supported by gemini-app-delegate run and copy the generated command.
                </p>
              </div>

              <div className="composer-card ed-crosshair-box">
                <CrosshairMarks />
                <div className="composer-row">
                  <div>
                    <span className="field-lbl">Execution mode</span>
                    <div className="tab-track tab-track-grid-2" role="tablist" aria-label="Composer mode">
                      {(["chat", "task"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          role="tab"
                          aria-selected={mode === m}
                          className="tab-btn"
                          onClick={() => setMode(m)}
                        >
                          {mode === m && (
                            <motion.span layoutId="gad-composer-mode-pill" className="tab-pill" transition={JG_SPRING} />
                          )}
                          <span className="tab-label">{m}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="field-lbl">Model hint</span>
                    <div className="tab-track tab-track-grid-4" role="tablist" aria-label="Model hint">
                      {["auto", "carbon", "neon", "hydrogen"].map((h) => (
                        <button
                          key={h}
                          type="button"
                          role="tab"
                          aria-selected={modelHint === h}
                          className="tab-btn"
                          onClick={() => setModelHint(h)}
                        >
                          {modelHint === h && (
                            <motion.span layoutId="gad-model-pill" className="tab-pill" transition={JG_SPRING} />
                          )}
                          <span className="tab-label">{h}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="composer-toggles">
                    <button
                      type="button"
                      className="toggle-pill"
                      aria-pressed={tempChat}
                      onClick={() => setTempChat((v) => !v)}
                    >
                      <span>--temp-chat</span>
                      <span className="toggle-state">{tempChat ? "[ ON ]" : "[ OFF ]"}</span>
                    </button>
                    <button
                      type="button"
                      className="toggle-pill"
                      aria-pressed={includeContext}
                      onClick={() => setIncludeContext((v) => !v)}
                    >
                      <span>--context-file</span>
                      <span className="toggle-state">{includeContext ? "[ ON ]" : "[ OFF ]"}</span>
                    </button>
                    <button
                      type="button"
                      className="toggle-pill"
                      aria-pressed={noWait}
                      onClick={() => setNoWait((v) => !v)}
                    >
                      <span>--no-wait</span>
                      <span className="toggle-state">{noWait ? "[ ON ]" : "[ OFF ]"}</span>
                    </button>
                  </div>
                </div>

                <div className={`code-panel ed-crosshair-box${copiedKey === "cli" ? " is-copied" : ""}`}>
                  <CrosshairMarks />
                  <div className="code-head">
                    <span>Generated command</span>
                    <button
                      type="button"
                      className="bracket-btn"
                      data-copy-btn
                      onClick={() => copyText("cli", builtCmd)}
                    >
                      <BracketCorners />
                      {copiedKey === "cli" ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                      <span>{copiedKey === "cli" ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="code-body"><code>{builtCmd}</code></pre>
                </div>
              </div>

              <div className="fallback-panel ed-crosshair-box">
                <CrosshairMarks />
                <div className="fallback-head">
                  <div>
                    <h3 className="fallback-title">30-minute fallback window timeline</h3>
                    <p className="fallback-desc">
                      Illustrative 52-slot upright-slat timeline for Antigravity quota fallback (<code>GEMINI_FALLBACK_MINUTES=30</code>). Use the inline chat commands below to control it manually.
                    </p>
                  </div>
                  <div className="fallback-figure tabular-nums">30m</div>
                </div>

                <div className="fallback-bars-wrap" role="img" aria-label="Illustrative 52-bar 30-minute fallback window timeline with current slot highlighted">
                  <div className="fallback-guide" style={{ top: "24%" }}>
                    <span>22m left</span>
                  </div>
                  <div className="fallback-guide" style={{ top: "52%" }}>
                    <span>15m left</span>
                  </div>
                  <div className="fallback-guide" style={{ top: "80%" }}>
                    <span>6m left</span>
                  </div>
                  <div className="fallback-bars">
                    {fallbackBars.map((bar) => (
                      <span
                        key={bar.index}
                        className={`fallback-bar${bar.index === ACTIVE_FALLBACK_BAR ? " is-now" : ""}`}
                        style={{ background: bar.background }}
                      />
                    ))}
                  </div>
                  <div className="fallback-axis tabular-nums">
                    <span>0m</span>
                    <span>10m</span>
                    <span>20m</span>
                    <span>30m</span>
                  </div>
                </div>

                <ul className="hairline-list" aria-label="Antigravity quota fallback chat commands">
                  {FALLBACK_COMMANDS.map(([cmd, desc], idx) => (
                    <li key={cmd} className="hairline-row">
                      <span className="row-index tabular-nums">0{idx + 1}</span>
                      <code className="hairline-cmd">{cmd}</code>
                      <span className="hairline-desc">{desc}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section id="install" className="band">
            <div className="f2-container">
              <div className="ed-chapter-head">
                <div className="ed-chapter-title-col">
                  <span className="ed-kicker">[ 05 / INSTALL ]</span>
                  <h2 className="section-title">Install and Release v0.2.2</h2>
                </div>
                <p className="section-desc">
                  Choose a setup method or download verified release archives directly from GitHub Releases.
                </p>
              </div>

              <div className="tab-track tab-track-grid-4" role="tablist" aria-label="Install methods">
                {(Object.keys(INSTALL_TABS) as Array<keyof typeof INSTALL_TABS>).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={installKey === k}
                    className="tab-btn"
                    onClick={() => setInstallKey(k)}
                  >
                    {installKey === k && (
                      <motion.span layoutId="gad-inst-pill" className="tab-pill" transition={JG_SPRING} />
                    )}
                    <span className="tab-label">{INSTALL_TABS[k].label}</span>
                  </button>
                ))}
              </div>

              <div className="f2-grid-12 install-grid">
                <div className="install-main">
                  <div className={`code-panel ed-crosshair-box${copiedKey === "inst" ? " is-copied" : ""}`}>
                    <CrosshairMarks />
                    <div className="code-head">
                      <span>{INSTALL_TABS[installKey].label}</span>
                      <button
                        type="button"
                        className="bracket-btn"
                        onClick={() => copyText("inst", INSTALL_TABS[installKey].code)}
                      >
                        <BracketCorners />
                        {copiedKey === "inst" ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                        <span>{copiedKey === "inst" ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                    <pre className="code-body"><code>{INSTALL_TABS[installKey].code}</code></pre>
                  </div>
                </div>
                <div className="install-side">
                  {DOWNLOADS.map((d, idx) => (
                    <div key={d.name} className="dl-row">
                      <span className="row-index tabular-nums">0{idx + 1}</span>
                      <div className="dl-copy">
                        <div className="dl-name">{d.name}</div>
                        <div className="dl-sub tabular-nums">{d.meta}</div>
                      </div>
                      <a className="bracket-btn" href={d.url}>
                        <BracketCorners />
                        <DownloadIcon size={16} />
                        <span>Get</span>
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </main>

        <footer className="site-footer">
          <div className="f2-container">
            <DoubleRule className="footer-rule" />
            <div className="footer-monument">
              <div className="footer-statement-col">
                <p className="footer-statement">Native desktop Gemini, scripted without tokens.</p>
                <a className="bracket-btn" href="#top">
                  <BracketCorners />
                  <span>Back to top</span>
                </a>
              </div>
              <nav className="footer-mono-links" aria-label="Footer links">
                <a href="https://github.com/eugmars825/gemini-app-delegate-win">GitHub Repo</a>
                <a href="https://github.com/eugmars825/gemini-app-delegate-win/releases/tag/v0.2.2">v0.2.2 Releases</a>
                <a href="https://eugmars825.github.io/">All Projects</a>
                <a href="https://eugmars825.github.io/robots.txt">robots.txt</a>
              </nav>
            </div>
            <div className="footer-attribution">
              Port and additions licensed under{" "}
              <a className="inline-link" href="https://github.com/eugmars825/gemini-app-delegate-win/blob/main/LICENSE">MITNC-1.0</a>.{" "}
              Upstream{" "}
              <a className="inline-link" href="https://github.com/monkey-sking/gemini-app-delegate">monkey-sking/gemini-app-delegate</a>{" "}
              remains under the{" "}
              <a className="inline-link" href="https://github.com/eugmars825/gemini-app-delegate-win/blob/main/LICENSE-MIT">MIT License</a>.
            </div>
          </div>
        </footer>

        <nav className="mobile-glass-dock" aria-label="Quick section navigation">
          {DOCK_ITEMS.map((item) => {
            const isCurrent = activeDock === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                className={`dock-link${isCurrent ? " is-active" : ""}`}
                aria-current={isCurrent ? "location" : undefined}
                onClick={() => setActiveDock(item.id)}
              >
                {renderDockIcon(item.id)}
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>
    </>
  );
}
