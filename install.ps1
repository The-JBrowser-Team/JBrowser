# Installs, or updates, JBrowser from the latest release on GitHub.
#
#   irm https://raw.githubusercontent.com/The-JBrowser-Team/JBrowser/main/install.ps1 | iex
#
# It downloads JBrowser-<version>-Setup.exe, compares it with its published SHA-256 fingerprint, and opens it. Windows
# then asks for permission, because JBrowser is installed for everyone on the PC. Run it again at any time to update.
# Set $env:JBROWSER_SILENT = "1" first to install without the setup's questions.
# Everything happens inside one function, so that `iex` never closes your PowerShell window.

function Install-JBrowser {
    $ErrorActionPreference = "Stop"
    $ProgressPreference = "SilentlyContinue"                     # the progress bar slows downloads a lot
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $repo = "The-JBrowser-Team/JBrowser"
    $agent = @{ "User-Agent" = "JBrowser-install" }

    if (-not [Environment]::Is64BitOperatingSystem) { throw "JBrowser needs 64-bit Windows 10 or 11." }

    Write-Host ""
    Write-Host "JBrowser" -ForegroundColor Cyan
    $release = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers $agent
    $setup = $release.assets | Where-Object { $_.name -match '^JBrowser-\d+\.\d+\.\d+-Setup\.exe$' } | Select-Object -First 1
    $sum = $release.assets | Where-Object { $setup -and $_.name -eq "$($setup.name).sha256" } | Select-Object -First 1
    if (-not $setup -or -not $sum) { throw "The latest release ($($release.tag_name)) has no setup file. See $($release.html_url)" }
    $version = $release.tag_name.TrimStart("v")

    $work = Join-Path $env:TEMP "JBrowser-Install-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
    New-Item -ItemType Directory $work | Out-Null
    try {
        $file = Join-Path $work $setup.name
        Write-Host ("Downloading version {0} ({1:N0} MB)..." -f $version, ($setup.size / 1MB))
        Invoke-WebRequest $setup.browser_download_url -OutFile $file -UseBasicParsing -Headers $agent

        $content = (Invoke-WebRequest $sum.browser_download_url -UseBasicParsing -Headers $agent).Content
        if ($content -is [byte[]]) { $content = [Text.Encoding]::ASCII.GetString($content) }   # served as binary
        if ((Get-FileHash $file -Algorithm SHA256).Hash -ne ($content.Trim() -split '\s+')[0]) {
            throw "The download is damaged or has been changed (its fingerprint doesn't match). Nothing was installed."
        }
        Write-Host "It matches the published fingerprint." -ForegroundColor Green

        Write-Host "Opening the setup. Windows will ask for permission..."
        # Windows PowerShell 5.1 refuses an empty -ArgumentList, so it is only passed when there is one.
        $start = @{ FilePath = $file; PassThru = $true; Wait = $true }
        if ($env:JBROWSER_SILENT) { $start.ArgumentList = "/S" }
        $p = Start-Process @start
        if ($p.ExitCode -eq 0) { Write-Host "Done." -ForegroundColor Green }
        else { Write-Host "The setup ended with code $($p.ExitCode) (cancelled or failed). Run the command again to retry." -ForegroundColor Yellow }
    } finally {
        Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Install-JBrowser
