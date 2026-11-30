# Packages the TV app, installs it on a TV with Homebrew Channel (root SSH) and launches it.
# Run tools/authorize-tv-key.ps1 once first, so no password is needed.
#   powershell -ExecutionPolicy Bypass -File tools/install-tv.ps1 -Tv 192.168.2.109
param(
    [Parameter(Mandatory = $true)][string]$Tv,
    [switch]$NoLaunch
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$appInfo = Get-Content (Join-Path $root 'tv\appinfo.json') -Raw | ConvertFrom-Json
$appId = $appInfo.id
$ipkName = "${appId}_$($appInfo.version)_all.ipk"
$ipk = Join-Path $root "dist\$ipkName"
$ssh = @('-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'LogLevel=ERROR')

Push-Location $root
try {
    & npx ares-package tv -o dist | Out-Null
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $ipk)) { throw 'Packaging failed.' }
}
finally {
    Pop-Location
}

& scp @ssh $ipk "root@${Tv}:/tmp/$ipkName"
if ($LASTEXITCODE -ne 0) { throw 'Could not copy the package to the TV (is the SSH key authorized?).' }

# Same install service the LG developer tools use. It reports progress until "installed".
$remote = @"
luna-send -i -f luna://com.webos.appInstallService/dev/install '{"id":"com.ares.defaultName","ipkUrl":"/tmp/$ipkName","subscribe":true}' > /tmp/pw-install.log 2>&1 &
P=`$!
for i in `$(seq 1 60); do sleep 1; if grep -qE '"state": ?"(installed|install failed)"|errorText' /tmp/pw-install.log; then break; fi; done
kill `$P 2>/dev/null
grep -E '"state"|errorText' /tmp/pw-install.log | tail -1
rm -f /tmp/$ipkName /tmp/pw-install.log
"@
$result = & ssh @ssh "root@$Tv" ($remote -replace "`r", '')
if (-not ($result -match '"installed"')) { throw "Install failed: $result" }
Write-Output "Installed $appId $($appInfo.version) on $Tv."

if (-not $NoLaunch) {
    # "luna-send -n 1" prints nothing and doesn't act on some TVs; interactive mode (-i) does.
    $launch = "luna-send -i luna://com.webos.applicationManager/launch '{`"id`":`"$appId`"}' > /tmp/pw-launch.log 2>&1 & P=`$!; sleep 3; kill `$P 2>/dev/null; cat /tmp/pw-launch.log; rm -f /tmp/pw-launch.log"
    $launched = & ssh @ssh "root@$Tv" $launch
    if ($launched -match '"returnValue": ?true') { Write-Output 'Launched.' } else { Write-Warning "Launch did not confirm: $launched" }
}
