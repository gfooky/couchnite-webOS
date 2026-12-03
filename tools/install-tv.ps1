# Packages the TV app, installs it on a TV with Homebrew Channel (root SSH) and launches it.
# Run tools/authorize-tv-key.ps1 once first, so no password is needed.
#   powershell -ExecutionPolicy Bypass -File tools/install-tv.ps1 -Tv 192.168.2.109
# With a downloaded release instead of building it:
#   powershell -ExecutionPolicy Bypass -File tools/install-tv.ps1 -Tv 192.168.2.109 -Ipk com.playnitewebos.app_0.6.9_all.ipk
param(
    [Parameter(Mandatory = $true)][string]$Tv,
    [string]$Ipk, # an already built package (e.g. from the Releases page); skips packaging
    [switch]$NoLaunch
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$appInfo = Get-Content (Join-Path $root 'tv\appinfo.json') -Raw | ConvertFrom-Json
$appId = $appInfo.id
$ipkName = "${appId}_$($appInfo.version)_all.ipk"
$package = Join-Path $root "dist\$ipkName"
# accept-new: trust a TV at a new IP the first time (DHCP), still refuse a changed key
$ssh = @('-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'LogLevel=ERROR', '-o', 'StrictHostKeyChecking=accept-new')

if ($Ipk) {
    $package = (Resolve-Path $Ipk).Path # not $ipk: PowerShell names ignore case
    $ipkName = Split-Path -Leaf $package
}
else {
Push-Location $root
try {
    # the app plus its background service (tv-service: return after a game, Wake-on-LAN)
    & npx ares-package tv tv-service -o dist | Out-Null
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $package)) { throw 'Packaging failed.' }
}
finally {
    Pop-Location
}
}

& scp @ssh $package "root@${Tv}:/tmp/$ipkName"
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
# Scripts are copied to the TV as files and run there. Passing them as an ssh argument breaks
# (Windows PowerShell 5.1 strips the JSON's double quotes) and so does stdin (luna-send in the
# background swallows the rest of the script).
function Invoke-TvScript([string]$Script) {
    $local = Join-Path ([System.IO.Path]::GetTempPath()) 'pw-tv-script.sh'
    [System.IO.File]::WriteAllText($local, ($Script -replace "`r", ''), (New-Object System.Text.UTF8Encoding $false))
    & scp @ssh $local "root@${Tv}:/tmp/pw-tv-script.sh" | Out-Null
    Remove-Item $local -ErrorAction SilentlyContinue
    & ssh @ssh "root@$Tv" 'sh /tmp/pw-tv-script.sh; rm -f /tmp/pw-tv-script.sh'
}

$result = Invoke-TvScript $remote
if (-not ($result -match '"installed"')) { throw "Install failed: $result" }
Write-Output "Installed $ipkName on $Tv."

# The background service holds off the TV's own screensaver, which needs system permissions:
# Homebrew Channel's elevate-service runs it as root. Redone after every install.
$elevate = @"
E=/media/developer/apps/usr/palm/services/org.webosbrew.hbchannel.service/elevate-service
if [ -x "`$E" ]; then "`$E" $appId.service > /tmp/pw-elevate.log 2>&1; echo "elevate exit `$?"; tail -2 /tmp/pw-elevate.log; rm -f /tmp/pw-elevate.log; else echo 'elevate-service not found'; fi
"@
Write-Output (Invoke-TvScript $elevate)

if (-not $NoLaunch) {
    # "luna-send -n 1" prints nothing and doesn't act on some TVs; interactive mode (-i) does.
    $launch = @"
luna-send -i luna://com.webos.applicationManager/launch '{"id":"$appId"}' > /tmp/pw-launch.log 2>&1 &
P=`$!
sleep 3
kill `$P 2>/dev/null
cat /tmp/pw-launch.log
rm -f /tmp/pw-launch.log
"@
    $launched = Invoke-TvScript $launch
    if ($launched -match '"returnValue": ?true') { Write-Output 'Launched.' } else { Write-Warning "Launch did not confirm: $launched" }
}
