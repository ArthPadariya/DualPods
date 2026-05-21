param(
  [switch]$InstallBuildTools
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Test-MsvcInstalled {
  if (Get-Command cl.exe -ErrorAction SilentlyContinue) {
    return $true
  }

  $vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
  if (-not (Test-Path $vswhere)) {
    return $false
  }

  $installationPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
  return -not [string]::IsNullOrWhiteSpace($installationPath)
}

Write-Host "DualPods development environment setup" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js 20+ is required. Install from https://nodejs.org/ and rerun setup.ps1."
}

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw "npm was not found on PATH."
}

if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
  Write-Warning "Python is required by node-gyp. Installing through winget if available."
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    winget install --id Python.Python.3.12 --source winget --accept-package-agreements --accept-source-agreements
  }
}

if ($InstallBuildTools -or -not (Test-MsvcInstalled)) {
  Write-Warning "MSVC cl.exe was not found on PATH."
  Write-Host "Run scripts/windows/install-build-tools.ps1 from an elevated PowerShell to install Visual Studio Build Tools." -ForegroundColor Yellow
}

if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue) -and -not (Test-Path "$root\resources\ffmpeg\ffmpeg.exe")) {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host "Installing FFmpeg through winget..." -ForegroundColor Cyan
    winget install --id Gyan.FFmpeg --source winget --accept-package-agreements --accept-source-agreements
  } else {
    Write-Warning "winget was not found. Install FFmpeg manually or place ffmpeg.exe in resources\ffmpeg."
  }
}

Write-Host "Installing npm dependencies..." -ForegroundColor Cyan
npm install

Write-Host "Validating environment..." -ForegroundColor Cyan
npm run validate

Write-Host "Setup complete. Start the app with: npm run dev" -ForegroundColor Green
