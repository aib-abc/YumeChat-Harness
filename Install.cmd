@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
node "%~dp0install.mjs"
set "result=%errorlevel%"
echo.
pause
exit /b %result%
