@echo off
setlocal
cd /d "%~dp0" || exit /b 1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\manage.ps1" -Action Preview
set "rc=%errorlevel%"
if not "%rc%"=="0" pause
exit /b %rc%
