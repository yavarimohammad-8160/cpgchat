param(
  [string]$CerPath = ""
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$CertDir = Join-Path $Root "certs"

if (-not $CerPath) {
  $CerPath = Join-Path $CertDir "dev-cert.cer"
}

if (-not (Test-Path -LiteralPath $CerPath)) {
  $PemPath = Join-Path $CertDir "dev-cert.pem"
  if (Test-Path -LiteralPath $PemPath) {
    Write-Host "CER missing - exporting from existing PEM (keys unchanged)..."
    Push-Location $Root
    try {
      node (Join-Path $PSScriptRoot "gen-dev-certs.mjs") --export-cer
    } finally {
      Pop-Location
    }
  }
}

if (-not (Test-Path -LiteralPath $CerPath)) {
  throw "Certificate not found: $CerPath"
}

Write-Host "Importing into CurrentUser Root: $CerPath"
$imported = Import-Certificate -FilePath $CerPath -CertStoreLocation "Cert:\CurrentUser\Root"
Write-Host "Trusted:" $imported.Subject
Write-Host "Thumbprint:" $imported.Thumbprint
Write-Host "OK. Restart Chrome/Edge, then open https://LAN-IP:5173"
Write-Host "Each colleague PC must run this script once."
