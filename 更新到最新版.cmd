@echo off
setlocal
cd /d "%~dp0" || exit /b 1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\manage.ps1" -Action Update
set "rc=%errorlevel%"
pause
exit /b %rc%
