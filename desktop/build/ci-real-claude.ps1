# CI: install the official Claude Desktop (MSIX) on a clean Windows runner, then install Claude Reels
# with the real installer (no simulation), check the integration, and uninstall again.
param([string]$Setup = "desktop\releases\Claude-Reels-Setup-x64.exe")
$ErrorActionPreference = 'Stop'
$msix = Join-Path $env:RUNNER_TEMP 'Claude.msix'
Invoke-WebRequest -Uri 'https://claude.ai/api/desktop/win32/x64/msix/latest/redirect' -OutFile $msix -UseBasicParsing
Add-AppxPackage -Path $msix
$pkg = Get-AppxPackage -Name Claude | Select-Object -First 1
if (-not $pkg) { throw 'Claude Desktop MSIX did not install' }
Write-Host "Claude Desktop $($pkg.Version) ($($pkg.PackageFamilyName))"

$log = Join-Path $env:RUNNER_TEMP 'setup.log'
$p = Start-Process -FilePath $Setup -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOLAUNCH=1', "/LOG=$log" -Wait -PassThru
Get-Content $log | Select-String 'configure' | ForEach-Object { $_.Line }
if ($p.ExitCode -ne 0) { throw "Setup exit code $($p.ExitCode)" }

$cfg = Join-Path $env:LOCALAPPDATA "Packages\$($pkg.PackageFamilyName)\LocalCache\Roaming\Claude\claude_desktop_config.json"
if (-not (Test-Path $cfg)) { throw "Config not written: $cfg" }
$json = Get-Content $cfg -Raw | ConvertFrom-Json
if (-not $json.mcpServers.'claude-reels') { throw 'claude-reels entry missing' }
Write-Host "Config OK: $cfg"

$app = Join-Path $env:LOCALAPPDATA 'Programs\ClaudeReels'
& "$app\runtime\node.exe" "$app\app\dist\installer\configure.mjs" verify --app $app
if ($LASTEXITCODE -ne 0) { throw 'verify failed' }

$u = Start-Process -FilePath "$app\unins000.exe" -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait -PassThru
Start-Sleep -Seconds 5
$json = Get-Content $cfg -Raw | ConvertFrom-Json
if ($json.mcpServers.'claude-reels') { throw 'entry not removed by uninstall' }
if (Test-Path "$app\app") { throw 'application files not removed' }
Write-Host 'Real Claude Desktop install/uninstall: OK'
