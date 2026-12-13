#!/usr/bin/env bash
set -euo pipefail

# Installer for gemini-app-delegate + Antigravity plugin on macOS (Apple Silicon / Intel)

INSTALL_CUA=0
SKIP_PLUGIN=0
for arg in "$@"; do
  case "$arg" in
    --install-cua) INSTALL_CUA=1 ;;
    --skip-plugin) SKIP_PLUGIN=1 ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/install-macos.sh [--install-cua] [--skip-plugin]

Options:
  --install-cua   Install cua-driver automatically via Homebrew if missing
  --skip-plugin   Only install the CLI; skip Antigravity plugin setup
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

if [ "$(uname -s)" != "Darwin" ]; then
  echo "Error: scripts/install-macos.sh must be run on macOS." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PLUGIN_DIR="$HOME/.gemini/config/plugins/gemini-app-delegate"
REPO_URL="https://github.com/eugmars825/gemini-app-delegate-win.git"

echo "=== Checking native Gemini.app ==="
if [ -d "/Applications/Gemini.app" ] || [ -d "$HOME/Applications/Gemini.app" ]; then
  echo "[ok] Found native Gemini.app"
else
  echo "[warn] Gemini.app not found in /Applications. Download from https://gemini.google/mac"
fi

echo "=== Checking cua-driver ==="
if ! command -v cua-driver >/dev/null 2>&1; then
  if [ "$INSTALL_CUA" -eq 1 ] && command -v brew >/dev/null 2>&1; then
    echo "Installing cua-driver via Homebrew..."
    brew install --cask cuadriver
  else
    echo "[warn] cua-driver not found on PATH."
    echo "       Install via: brew install --cask cuadriver"
    echo "       Or:          curl -fsSL https://cua.ai/driver/install.sh | bash"
  fi
else
  echo "[ok] Found $(command -v cua-driver)"
fi

echo "=== Installing gemini-app-delegate CLI ==="
if [ -f "$REPO_ROOT/pyproject.toml" ]; then
  if command -v uv >/dev/null 2>&1; then
    uv tool install --force "$REPO_ROOT"
  elif command -v pipx >/dev/null 2>&1; then
    pipx install --force "$REPO_ROOT"
  else
    python3 -m pip install --user --upgrade "$REPO_ROOT"
  fi
else
  if command -v uv >/dev/null 2>&1; then
    uv tool install --force "git+$REPO_URL"
  elif command -v pipx >/dev/null 2>&1; then
    pipx install --force "git+$REPO_URL"
  else
    python3 -m pip install --user --upgrade "git+$REPO_URL"
  fi
fi

if [ "$SKIP_PLUGIN" -eq 0 ] && [ -f "$REPO_ROOT/plugin.json" ]; then
  echo "=== Installing Antigravity plugin into $PLUGIN_DIR ==="
  mkdir -p "$PLUGIN_DIR/hooks" "$PLUGIN_DIR/skills/gemini-app-delegate"
  cp "$REPO_ROOT/plugin.json" "$PLUGIN_DIR/plugin.json"
  cp "$REPO_ROOT/mcp_config.json" "$PLUGIN_DIR/mcp_config.json"
  if [ -f "$REPO_ROOT/hooks/hooks.macos.json" ]; then
    cp "$REPO_ROOT/hooks/hooks.macos.json" "$PLUGIN_DIR/hooks.json"
  else
    cp "$REPO_ROOT/hooks.json" "$PLUGIN_DIR/hooks.json"
  fi
  cp "$REPO_ROOT/hooks/quota_fallback.py" "$PLUGIN_DIR/hooks/quota_fallback.py"
  chmod +x "$PLUGIN_DIR/hooks/quota_fallback.py"
  cp "$REPO_ROOT/skills/gemini-app-delegate/SKILL.md" "$PLUGIN_DIR/skills/gemini-app-delegate/SKILL.md"
  cp "$REPO_ROOT/README.md" "$PLUGIN_DIR/README.md"
  echo "[ok] Installed Antigravity plugin (macOS python3 hooks configured)"
fi

export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "=== Verifying CLI ==="
if command -v gemini-app-delegate >/dev/null 2>&1; then
  gemini-app-delegate --version
  gemini-app-delegate doctor || true
else
  echo "[warn] gemini-app-delegate is not yet on your active shell PATH (try adding ~/.local/bin)."
fi

cat <<'EOF'

Next steps on macOS:
  1. Ensure Accessibility permission is granted: cua-driver permissions grant
  2. Open /Applications/Gemini.app and pre-authorize Connected Folders once:
     New conversation -> Task -> Folders -> Add new folder...
  3. Discover authorized folders:
     gemini-app-delegate folders --refresh
EOF
