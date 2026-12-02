# Builds the Playnite extension and copies it into Playnite's Extensions folder.
# Playnite must be closed (it locks the dll). Start it again afterwards.
param(
    [string]$PlayniteData = (Join-Path $env:APPDATA 'Playnite')
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root 'extension'

if (Get-Process -Name 'Playnite.DesktopApp', 'Playnite.FullscreenApp' -ErrorAction SilentlyContinue) {
    Write-Error 'Close Playnite before installing the extension.'
}

& dotnet build $project -c Release -nologo
if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }

$target = Join-Path $PlayniteData 'Extensions\PlayniteWebOS'
New-Item -ItemType Directory -Force $target | Out-Null
$output = Join-Path $project 'bin\Release'
foreach ($file in 'PlayniteWebOS.dll', 'PlayniteWebOS.pdb', 'extension.yaml', 'icon.png') {
    $source = Join-Path $output $file
    if (Test-Path $source) { Copy-Item $source $target -Force }
}
Write-Output "Extension installed in $target. Start Playnite."
