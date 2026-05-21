$ErrorActionPreference = "Stop"

if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
  throw "winget is required for automated Visual Studio Build Tools installation. Install from Microsoft App Installer first."
}

winget install --id Microsoft.VisualStudio.2022.BuildTools --source winget --accept-package-agreements --accept-source-agreements --override "--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --add Microsoft.VisualStudio.Component.VC.Tools.x86.x64 --add Microsoft.VisualStudio.Component.Windows11SDK.22621"

Write-Host "Visual Studio Build Tools installation requested. Reopen PowerShell from a Developer Command Prompt or restart the terminal before rebuilding native modules." -ForegroundColor Green
