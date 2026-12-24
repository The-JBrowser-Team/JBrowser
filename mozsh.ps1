# Run a command in MozillaBuild's shell, non-interactively, from the Firefox source folder.
#   powershell -NoProfile -File C:\mozilla-source\jbrowser-gecko\mozsh.ps1 "./mach build"
param([Parameter(Mandatory = $true)][string]$Command, [string]$Dir = "/c/mozilla-source/firefox")

$env:MOZILLABUILD = "C:\mozilla-build\"
$env:MSYSTEM = "MSYS"
$env:MSYS2_PATH_TYPE = "inherit"            # keep the Windows PATH (as start-shell.bat's -full-path does)
$env:CHERE_INVOKING = "1"
$env:CYGWIN = $null; $env:INCLUDE = $null; $env:LIB = $null; $env:GITDIR = $null
# Git: GitHub Desktop's bundled copy (MozillaBuild has none).
$gitDir = Get-ChildItem "$env:LOCALAPPDATA\GitHubDesktop" -Directory -Filter "app-*" -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | Select-Object -First 1
if ($gitDir) { $env:PATH = "$($gitDir.FullName)\resources\app\git\cmd;$env:PATH" }
$env:PATH = "C:\mozilla-build\bin;C:\mozilla-build\python3;$env:USERPROFILE\.cargo\bin;$env:PATH"
$env:MOZCONFIG = "C:/mozilla-source/jbrowser-gecko/mozconfig"
$env:MACH_HIDE_DEV_DRIVE_SUGGESTION = "1"
& C:\mozilla-build\msys2\usr\bin\bash.exe -l -c "cd '$Dir' && $Command"
exit $LASTEXITCODE
