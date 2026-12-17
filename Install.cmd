@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
set "YUME_SETUP=%~dp0install.mjs"
rem Use the Node runtime built into DeepSeek Harness. Keep paths out of command text.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$candidates = if ($env:YUME_DSH_EXE) { $env:YUME_DSH_EXE } else {" ^
  "  Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Path -ErrorAction SilentlyContinue;" ^
  "  $key='\Microsoft\Windows\CurrentVersion\Uninstall\*';" ^
  "  foreach ($hive in 'HKCU:\Software','HKLM:\Software','HKLM:\Software\WOW6432Node') {" ^
  "    Get-ItemProperty -Path ($hive+$key) -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq 'DeepSeek Harness' } | ForEach-Object {" ^
  "      if ($_.InstallLocation) { Join-Path $_.InstallLocation 'DeepSeek Harness.exe' };" ^
  "      if ($_.DisplayIcon) { ($_.DisplayIcon -replace ',\s*-?\d+$','').Trim([char]34) }" ^
  "    }" ^
  "  };" ^
  "  Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\DeepSeek Harness.exe';" ^
  "  Join-Path $env:ProgramFiles 'DeepSeek Harness\DeepSeek Harness.exe'" ^
  "};" ^
  "$exe = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) -and ((Split-Path $_ -Leaf) -eq 'DeepSeek Harness.exe') -and (Test-Path -LiteralPath (Join-Path (Split-Path $_) 'resources\runtime\cli\bin\dsh.cmd') -PathType Leaf) } | Select-Object -First 1;" ^
  "if (!$exe) { Write-Host 'DeepSeek Harness Desktop not found. Start it first or set YUME_DSH_EXE to DeepSeek Harness.exe.'; exit 1 };" ^
  "$env:ELECTRON_RUN_AS_NODE='1'; $env:YUME_DSH_EXE=$exe; & $exe $env:YUME_SETUP | Out-Host; exit $LASTEXITCODE"
set "result=%errorlevel%"
echo.
if not defined YUME_INSTALL_QUIET pause
exit /b %result%
