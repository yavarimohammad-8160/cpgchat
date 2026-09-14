@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo CPGChat — نصب گواهی HTTPS (بدون Administrator)
echo گواهی در Current User Root نصب می‌شود.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0trust-cpgchat-cert.ps1"
if errorlevel 1 (
  echo.
  echo FAILED. اگر ExecutionPolicy مانع شد، به IT بگویید یا PowerShell را این‌طور اجرا کنید:
  echo   powershell -ExecutionPolicy Bypass -File trust-cpgchat-cert.ps1
  pause
  exit /b 1
)
echo.
echo Done.
echo 1) Chrome/Edge را کامل ببندید
echo 2) باز کنید: https://172.19.111.8:5173
echo 3) Settings - Install app  یا  منوی Chrome - Install app
echo.
pause
