---
title: Releasing
description: From a finished change to a release on GitHub and the website.
---

A Firefox build is too big for GitHub's free machines, so the setup file is made on the team's own PC and then tested on
a clean one of GitHub's.

1. Set the version in three files (`jb.py` stops if they differ), and write its section in
   [`CHANGELOG.md`](source:CHANGELOG.md):
    - `src/browser/app/profile/jbrowser.js` for JBrowser itself (`jbrowser.version`)
    - `src/browser/branding/jbrowser/branding.nsi` for the setup file (`JBrowserVersion`)
    - `src/browser/app/module.ver` for the program's details (`PRODUCTVERSION`)
2. Give the setup file its details, build, test and package:

    ```powershell
    python dev\make_sfx_stub.py --version 3.0.1.0 --product-version 3.0.1
    C:\mozilla-build\python3\python.exe jb.py sync
    powershell -NoProfile -ExecutionPolicy Bypass -File mozsh.ps1 "./mach build && ./mach package"
    ```

    The setup file and the portable zip land in `firefox\obj-jbrowser\dist`.

    After a change to an icon or to `module.ver`, first delete every `*.exe.rc` and `*.exe.res` under
    `obj-jbrowser\browser\app`: the build doesn't notice, and `private_browsing.exe` keeps its old icon in the Start menu.

3. Commit, tag and push:

    ```powershell
    git tag v3.0.1
    git push origin main v3.0.1
    ```

4. Make a **draft** release for the tag with four files. The names matter: the website, `install.ps1` and JBrowser 2's
   updater go by them.

    | File | |
    |---|---|
    | `JBrowser-3.0.1-Setup.exe` | the setup file |
    | `JBrowser-3.0.1-portable.zip` | the zip |
    | the same names with `.sha256` | their SHA-256 checksums |

5. Start **Actions › Setup file** with the tag. It installs, checks and uninstalls the draft on a clean Windows.
6. When it passes, publish the release and start **Actions › Website**, which gives the release its documentation and
   points the download buttons at it.

!!! danger "Never call it JBrowser-Setup-X.Y.Z.exe"
    JBrowser 2 looks for a file with that name and runs it with options that JBrowser 3's setup file doesn't know. With
    the name above, it shows the release and opens the download page instead.
