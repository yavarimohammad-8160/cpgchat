@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0add-CPGChat-host.ps1"
set ERR=%ERRORLEVEL%
if not "%ERR%"=="0" (
  echo ERROR: could not update hosts file. Code %ERR%
)
pause
exit /b %ERR%