# Generates certs/dev-key.pem + certs/dev-cert.pem for CPGChat pilot HTTPS.
$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$CertDir = Join-Path $Root "certs"
New-Item -ItemType Directory -Force -Path $CertDir | Out-Null

$ips = @("127.0.0.1", "172.19.111.8")
Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike "169.254*" -and $_.IPAddress -ne "127.0.0.1" } |
  ForEach-Object { $ips += $_.IPAddress }
$ips = $ips | Select-Object -Unique

# Prefer the Node generator: it writes IP SANs as iPAddress (required for https://172.19.111.8).
# New-SelfSignedCertificate -DnsName treats IPs as DNS names and Chrome rejects them for IP URLs.
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  Write-Host "Using scripts/gen-dev-certs.mjs (IP SAN + localhost)..."
  & node (Join-Path $PSScriptRoot "gen-dev-certs.mjs") --export-cer --trust
  if ($LASTEXITCODE -ne 0) { throw "gen-dev-certs.mjs failed" }
  Write-Host "Done."
  exit 0
}

$dnsNames = @("localhost", "cpgchat.local") + $ips
Write-Host "node not found; falling back to New-SelfSignedCertificate."
Write-Host "SAN names: $($dnsNames -join ', ')"

$cert = New-SelfSignedCertificate `
  -DnsName $dnsNames `
  -FriendlyName "CPGChat Dev" `
  -CertStoreLocation "Cert:\CurrentUser\My" `
  -NotAfter (Get-Date).AddYears(2) `
  -KeyExportPolicy Exportable `
  -KeySpec Signature `
  -HashAlgorithm SHA256

$pwd = ConvertTo-SecureString -String "cpgchat-dev" -Force -AsPlainText
$pfxPath = Join-Path $CertDir "dev.pfx"
Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $pwd | Out-Null

$openssl = Get-Command openssl -ErrorAction SilentlyContinue
$keyPem = Join-Path $CertDir "dev-key.pem"
$crtPem = Join-Path $CertDir "dev-cert.pem"

if ($openssl) {
  & openssl pkcs12 -in $pfxPath -nocerts -nodes -passin pass:cpgchat-dev -out $keyPem
  & openssl pkcs12 -in $pfxPath -clcerts -nokeys -passin pass:cpgchat-dev -out $crtPem
} else {
  Add-Type -AssemblyName System.Security
  $pfxBytes = [System.IO.File]::ReadAllBytes($pfxPath)
  $flags = [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::Exportable -bor `
           [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::PersistKeySet
  $x509 = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($pfxBytes, "cpgchat-dev", $flags)

  $certDer = $x509.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert)
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.AppendLine("-----BEGIN CERTIFICATE-----")
  [void]$sb.AppendLine([Convert]::ToBase64String($certDer, [System.Base64FormattingOptions]::InsertLineBreaks))
  [void]$sb.AppendLine("-----END CERTIFICATE-----")
  [System.IO.File]::WriteAllText($crtPem, $sb.ToString())

  $rsa = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($x509)
  if (-not $rsa) { throw "Could not export private key. Install OpenSSL or use Windows 10+." }
  $pkcs8 = $rsa.ExportPkcs8PrivateKey()
  $sb2 = New-Object System.Text.StringBuilder
  [void]$sb2.AppendLine("-----BEGIN PRIVATE KEY-----")
  [void]$sb2.AppendLine([Convert]::ToBase64String($pkcs8, [System.Base64FormattingOptions]::InsertLineBreaks))
  [void]$sb2.AppendLine("-----END PRIVATE KEY-----")
  [System.IO.File]::WriteAllText($keyPem, $sb2.ToString())
}

try {
  $store = New-Object System.Security.Cryptography.X509Certificates.X509Store("Root", "CurrentUser")
  $store.Open("ReadWrite")
  $store.Add($cert)
  $store.Close()
  Write-Host "Trusted in CurrentUser Root store."
} catch {
  Write-Host "Could not auto-trust cert: $_"
}

Write-Host "Wrote: $keyPem"
Write-Host "Wrote: $crtPem"
Write-Host "Done."
