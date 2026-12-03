# Builds the two files of a release into dist/:
#   CouchNite_<version>.pext                 Playnite extension (double-click or drag into Playnite)
#   com.playnitewebos.app_<version>_all.ipk  TV app with its background service
# Used by the GitHub release workflow; run it locally to check a release before tagging.
#   powershell -ExecutionPolicy Bypass -File tools/package-release.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'

$appInfo = Get-Content (Join-Path $root 'tv\appinfo.json') -Raw | ConvertFrom-Json
$version = $appInfo.version
$yaml = Get-Content (Join-Path $root 'extension\extension.yaml') -Raw
if ($yaml -notmatch "(?m)^Version:\s*$([regex]::Escape($version))\s*$") {
    throw "extension/extension.yaml is not at version $version (tv/appinfo.json). Bump both."
}

New-Item -ItemType Directory -Force $dist | Out-Null

# Playnite extension: a zip of the extension folder, renamed .pext
& dotnet build (Join-Path $root 'extension') -c Release --nologo -v q
if ($LASTEXITCODE -ne 0) { throw 'Extension build failed.' }
$bin = Join-Path $root 'extension\bin\Release'
$pext = Join-Path $dist "CouchNite_$version.pext"
$zip = [System.IO.Path]::ChangeExtension($pext, '.zip')
Remove-Item $pext, $zip -ErrorAction SilentlyContinue
$files = 'PlayniteWebOS.dll', 'extension.yaml', 'icon.png' | ForEach-Object { Join-Path $bin $_ }
Compress-Archive -Path $files -DestinationPath $zip
Move-Item $zip $pext

# TV app + service
Push-Location $root
try {
    & npx ares-package tv tv-service -o dist | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'TV packaging failed.' }
}
finally {
    Pop-Location
}
$ipk = Join-Path $dist "$($appInfo.id)_${version}_all.ipk"
if (-not (Test-Path $ipk)) { throw "Missing $ipk" }

Write-Output $pext
Write-Output $ipk
