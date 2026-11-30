# One-time setup for a TV with Homebrew Channel (root + SSH server enabled):
# copies your SSH public key to the TV so installs no longer ask for the password.
# Asks for the TV's SSH password once (Homebrew Channel default: alpine — change it afterwards).
param(
    [Parameter(Mandatory = $true)][string]$Tv,
    [string]$PublicKey = (Join-Path $env:USERPROFILE '.ssh\id_ed25519.pub')
)
$ErrorActionPreference = 'Stop'

if (-not (Test-Path $PublicKey)) {
    throw "No SSH key at $PublicKey. Create one with: ssh-keygen -t ed25519"
}

Get-Content $PublicKey | ssh "root@$Tv" "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys"
if ($LASTEXITCODE -eq 0) {
    Write-Output "Key authorized on $Tv."
}
