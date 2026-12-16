# One-time setup: stores the deploy SSH password encrypted with Windows DPAPI.
# The blob can only be decrypted by the same Windows user on the same machine.
$ErrorActionPreference = 'Stop'

$dir = Join-Path $env:USERPROFILE '.pragati'
$path = Join-Path $dir 'deploy.pwd'

if (-not (Test-Path $dir)) {
	New-Item -ItemType Directory -Path $dir | Out-Null
}

$password = Read-Host 'SSH password for deployment' -AsSecureString
$confirm = Read-Host 'Confirm password' -AsSecureString

$plain = [System.Net.NetworkCredential]::new('', $password).Password
$plainConfirm = [System.Net.NetworkCredential]::new('', $confirm).Password
if ($plain -ne $plainConfirm) {
	throw 'Passwords do not match.'
}

ConvertFrom-SecureString $password | Set-Content -Path $path -Force -NoNewline
Write-Host "Saved encrypted password to $path"
Write-Host 'Run .\scripts\deploy.ps1 to deploy without entering the password again.'
