@echo off
chcp 65001 >nul
setlocal EnableExtensions

:: Add 172.19.111.8 CPGChat.cpg-pars.com to Windows hosts (needs Administrator)
net session >nul 2>&1
if errorlevel 1 (
  echo Requesting Administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

set "HOSTS=%SystemRoot%\System32\drivers\etc\hosts"
set "IP=172.19.111.8"
set "NAME=CPGChat.cpg-pars.com"

if not exist "%HOSTS%" (
  echo ERROR: hosts file not found: %HOSTS%
  pause
  exit /b 1
)

:: Backup once
if not exist "%HOSTS%.cpgchat.bak" copy /Y "%HOSTS%" "%HOSTS%.cpgchat.bak" >nul

:: Remove any previous lines for this hostname, then append fresh mapping
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$p=$env:HOSTS; if (-not $p) { $p='%HOSTS%' };" ^
  "$ip='%IP%'; $name='%NAME%';" ^
  "$lines = Get-Content -LiteralPath $p -ErrorAction Stop;" ^
  "$filtered = $lines | Where-Object { $_ -notmatch '(?i)\bCPGChat\.cpg-pars\.com\b' };" ^
  "if ($filtered.Count -gt 0 -and $filtered[-1].ToString().Trim() -ne '') { $filtered += '' };" ^
  "$filtered += \"$ip $name\";" ^
  "$filtered | Set-Content -LiteralPath $p -Encoding ASCII;"

if errorlevel 1 (
  echo ERROR: could not update hosts file.
  pause
  exit /b 1
)

echo.
echo OK: %NAME%  -^>  %IP%
echo.
echo Now open:
echo   https://CPGChat.cpg-pars.com:5173
echo.
echo Note: If the browser warns about the certificate name, the server admin
echo must regenerate the HTTPS cert to include CPGChat.cpg-pars.com, then
echo re-run the cert install on this PC.
echo.
pause
endlocal
