[CmdletBinding()]
param(
    [switch]$SkipPlugin
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir "..")
$PluginDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\gemini-app-delegate"
$RepoUrl = "https://github.com/eugmars825/gemini-app-delegate-win.git"

Write-Host "=== Checking native Gemini.exe ==="
$geminiCandidates = @(
    (Join-Path $env:LOCALAPPDATA "Google\Gemini\Gemini.exe"),
    (Join-Path $env:ProgramFiles "Google\Gemini\Gemini.exe")
)
$geminiFound = $geminiCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($geminiFound) {
    Write-Host "[ok] Found $geminiFound"
} else {
    Write-Warning "Gemini.exe not found under %LOCALAPPDATA%\Google\Gemini\Gemini.exe"
}

Write-Host "=== Checking cua-driver ==="
$cuaCmd = Get-Command cua-driver -ErrorAction SilentlyContinue
if (-not $cuaCmd) {
    $cuaFallback = Join-Path $env:APPDATA "uv\tools\cua-driver\Lib\site-packages\cua_driver\bin\cua-driver.exe"
    if (Test-Path $cuaFallback) {
        Write-Host "[ok] Found $cuaFallback"
    } else {
        Write-Warning "cua-driver not found. Install with: uv tool install cua-driver  (or: irm https://cua.ai/driver/install.ps1 | iex)"
    }
} else {
    Write-Host "[ok] Found $($cuaCmd.Source)"
}

Write-Host "=== Installing gemini-app-delegate CLI ==="
$pyprojectPath = Join-Path $RepoRoot "pyproject.toml"
$installTarget = if (Test-Path $pyprojectPath) { $RepoRoot.Path } else { "git+$RepoUrl" }
if (Get-Command uv -ErrorAction SilentlyContinue) {
    uv tool install --force $installTarget
} elseif (Get-Command pipx -ErrorAction SilentlyContinue) {
    pipx install --force $installTarget
} else {
    python -m pip install --user --upgrade $installTarget
}

if (-not $SkipPlugin -and (Test-Path (Join-Path $RepoRoot "plugin.json"))) {
    Write-Host "=== Installing Antigravity plugin into $PluginDir ==="
    New-Item -ItemType Directory -Force -Path (Join-Path $PluginDir "hooks") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PluginDir "skills\gemini-app-delegate") | Out-Null
    Copy-Item (Join-Path $RepoRoot "plugin.json") (Join-Path $PluginDir "plugin.json") -Force
    Copy-Item (Join-Path $RepoRoot "mcp_config.json") (Join-Path $PluginDir "mcp_config.json") -Force
    Copy-Item (Join-Path $RepoRoot "hooks.json") (Join-Path $PluginDir "hooks.json") -Force
    Copy-Item (Join-Path $RepoRoot "hooks\quota_fallback.py") (Join-Path $PluginDir "hooks\quota_fallback.py") -Force
    Copy-Item (Join-Path $RepoRoot "skills\gemini-app-delegate\SKILL.md") (Join-Path $PluginDir "skills\gemini-app-delegate\SKILL.md") -Force
    Copy-Item (Join-Path $RepoRoot "README.md") (Join-Path $PluginDir "README.md") -Force
    Write-Host "[ok] Installed Antigravity plugin (Windows hooks configured)"
}

Write-Host "=== Verifying CLI ==="
if (Get-Command gemini-app-delegate -ErrorAction SilentlyContinue) {
    gemini-app-delegate --version
    gemini-app-delegate doctor
} else {
    Write-Warning "gemini-app-delegate not yet on PATH (ensure %USERPROFILE%\.local\bin is on PATH and restart shell)."
}
