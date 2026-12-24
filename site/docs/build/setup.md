---
title: Building JBrowser from nothing
nav_title: Set up and build
description: From an empty Windows PC to a JBrowser you built yourself.
---

JBrowser's repository holds only JBrowser's side: its own files and small patches to Firefox's. Firefox itself is
Mozilla's official source archive, unpacked next to it. You need 64-bit Windows, about 40 GB free on `C:`, and a few
hours the first time, most of them waiting.

1. Install [MozillaBuild](https://ftp.mozilla.org/pub/mozilla/libraries/win32/MozillaBuildSetup-Latest.exe) to
   `C:\mozilla-build`, and [Git](https://git-scm.com/download/win).

2. Get JBrowser. The folder matters: the scripts and Mozilla's build expect short, fixed paths.

    ```powershell
    git clone {{repo_url}}.git C:\mozilla-source\jbrowser-gecko
    ```

3. Get the Firefox release named in [`FIREFOX_VERSION`](source:FIREFOX_VERSION) and unpack it:

    ```powershell
    $v = (Get-Content C:\mozilla-source\jbrowser-gecko\FIREFOX_VERSION).Trim()
    curl.exe -L -o C:\mozilla-source\firefox.tar.xz "https://archive.mozilla.org/pub/firefox/releases/$v/source/firefox-$v.source.tar.xz"
    cd C:\mozilla-source; tar -xf firefox.tar.xz; Rename-Item "firefox-$($v -replace 'esr','')" firefox
    ```

    Compare its checksum with `SHA512SUMS` in the same folder on Mozilla's server.

4. Put JBrowser on top, and fetch the optimisation profile Mozilla made for this release:

    ```powershell
    cd C:\mozilla-source\jbrowser-gecko
    C:\mozilla-build\python3\python.exe jb.py apply
    powershell -NoProfile -ExecutionPolicy Bypass -File dev\fetch_pgo.ps1
    ```

5. Install Mozilla's build tools, then build:

    ```powershell
    powershell -NoProfile -ExecutionPolicy Bypass -File mozsh.ps1 "./mach --no-interactive bootstrap --application-choice browser"
    powershell -NoProfile -ExecutionPolicy Bypass -File mozsh.ps1 "./mach build"
    ```

`Start JBrowser.cmd` opens what you built, with its own profile in `C:\mozilla-source\profiles\dev`.

!!! warning "Microsoft Defender"
    `mach bootstrap` offers to exclude the source and tool folders from Microsoft Defender's scans. That's a Windows
    prompt, and you can decline it. Builds are slower without it.
