@echo off
setlocal
cd /d "%~dp0" || exit /b 1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\start-bear-window.ps1"
set "rc=%errorlevel%"
if not "%rc%"=="0" pause
exit /b %rc%
