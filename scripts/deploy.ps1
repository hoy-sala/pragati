# Deploys the web container using the locally encrypted SSH password.
# Setup once with: powershell -File scripts/save-deploy-password.ps1
$ErrorActionPreference = 'Stop'

$path = Join-Path $env:USERPROFILE '.pragati\deploy.pwd'
if (-not (Test-Path $path)) {
	Write-Host "No saved deployment password. Run: powershell -File scripts/save-deploy-password.ps1" -ForegroundColor Red
	exit 1
}

try {
	$secure = (Get-Content $path -Raw).Trim() | ConvertTo-SecureString
	$env:DEPLOY_PASSWORD = [System.Net.NetworkCredential]::new('', $secure).Password
} catch {
	Write-Host 'Could not decrypt the saved password (different Windows account or machine?). Re-run save-deploy-password.ps1.' -ForegroundColor Red
	exit 1
}

$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
	node deploy.mjs @args
} finally {
	Pop-Location
}
exit $LASTEXITCODE
