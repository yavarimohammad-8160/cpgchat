param(
  [string]$CerPath = ""
)
$ErrorActionPreference = "Stop"
if (-not $CerPath) {
  $CerPath = Join-Path $PSScriptRoot "dev-cert.cer"
}
if (-not (Test-Path -LiteralPath $CerPath)) {
  throw "Certificate not found: $CerPath`nPut dev-cert.cer next to this script."
}
Write-Host "Importing into CurrentUser Root (no Admin required): $CerPath"
$imported = Import-Certificate -FilePath $CerPath -CertStoreLocation "Cert:\CurrentUser\Root"
Write-Host "Trusted:" $imported.Subject
Write-Host "Thumbprint:" $imported.Thumbprint
Write-Host "OK. Quit Chrome/Edge fully, then open https://172.19.111.8:5173"
