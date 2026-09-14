# One-shot: export CER from existing PEM (preferred) and trust in CurrentUser\Root.
$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Push-Location $Root
try {
  node (Join-Path $PSScriptRoot "gen-dev-certs.mjs") --export-cer --trust
} finally {
  Pop-Location
}
