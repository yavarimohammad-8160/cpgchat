$ErrorActionPreference = "Stop"
$HostsPath = Join-Path $env:SystemRoot "System32\drivers\etc\hosts"
$Ip = "172.19.111.8"
$Name = "CPGChat.cpg-pars.com"

if (-not (Test-Path -LiteralPath $HostsPath)) {
  Write-Host "ERROR: hosts file not found: $HostsPath"
  exit 1
}

$bak = "$HostsPath.cpgchat.bak"
if (-not (Test-Path -LiteralPath $bak)) {
  Copy-Item -LiteralPath $HostsPath -Destination $bak -Force
}

$lines = Get-Content -LiteralPath $HostsPath
$filtered = @($lines | Where-Object { $_ -notmatch '(?i)\bCPGChat\.cpg-pars\.com\b' })
if ($filtered.Count -gt 0 -and ([string]$filtered[-1]).Trim() -ne "") {
  $filtered += ""
}
$filtered += "$Ip $Name"
$filtered | Set-Content -LiteralPath $HostsPath -Encoding ASCII

Write-Host ""
Write-Host "OK: $Name  ->  $Ip"
Write-Host ""
Write-Host "Open: https://CPGChat.cpg-pars.com:5173"
Write-Host ""