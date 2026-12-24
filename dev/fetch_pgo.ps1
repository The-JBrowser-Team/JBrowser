# Mozilla's profile-guided-optimisation data for the Firefox release in FIREFOX_VERSION, into C:\mozilla-source\pgo
# (merged.profdata and en-US.log). mozconfig uses it when it's there. The profile comes from Mozilla's own build of
# the same revision, so the compiler gets the same hints Firefox is built with.
#   powershell -NoProfile -ExecutionPolicy Bypass -File dev\fetch_pgo.ps1
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$version = (Get-Content (Join-Path $repo "FIREFOX_VERSION")).Trim()
$branch = "mozilla-esr" + $version.Split(".")[0]
$ci = "https://firefox-ci-tc.services.mozilla.com/api"
$revision = $null
foreach ($n in 5..1) {
    $url = "https://archive.mozilla.org/pub/firefox/candidates/$version-candidates/build$n/win64/en-US/firefox-$version.json"
    $text = (curl.exe -s --max-time 20 $url) -join "`n"
    if ($text -match '"moz_source_stamp": "([0-9a-f]+)"') { $revision = $Matches[1]; break }
}
if (-not $revision) { throw "No Mozilla build found for $version" }
$index = "$ci/index/v1/task/gecko.v2.$branch.revision.$revision.firefox.win64-profile"
$task = (Invoke-RestMethod -TimeoutSec 30 $index).taskId
$out = "C:\mozilla-source\pgo"
New-Item -ItemType Directory -Force $out | Out-Null
$file = Join-Path $env:TEMP "profdata-$version.tar.xz"
foreach ($try in 1..4) {
    curl.exe -sSL --max-time 90 -o $file "$ci/queue/v1/task/$task/artifacts/public/build/profdata.tar.xz"
    if ($LASTEXITCODE -eq 0) { break }
}
if ($LASTEXITCODE -ne 0) { throw "The profile could not be downloaded" }
tar -xf $file -C $out
Remove-Item $file
Get-ChildItem $out | Select-Object Name, Length
"The profile of $version (revision $revision) is in $out"
