<p align="center">
  <a href="https://jbrowser.app/"><img src="assets/jbrowser.png" width="180" alt="JBrowser"></a>
</p>

<h1 align="center">JBrowser</h1>

<p align="center">
  Welcome to the internet - again.<br><br>
  <a href="https://jbrowser.app/">Website</a> &nbsp;
  <a href="https://jbrowser.app/download/">Download</a> &nbsp;
  <a href="https://jbrowser.app/changelog/">Changelog</a> &nbsp;
  <a href="https://jbrowser.app/docs/">Docs</a> &nbsp;
  <a href="https://www.youtube.com/@TheJBrowserTeam">YouTube</a>
</p>

JBrowser is a web browser for Windows that puts pages side by side on one long canvas, instead of behind tabs.

![Two pages side by side in JBrowser, a map and an article, with the sidebar on the left](site/static/img/shots/home-1771.webp)

Don't take our word for it: there's [a working model you can pull apart](https://jbrowser.app/#try) on the website.

## Download

**[Download JBrowser](https://jbrowser.app/download/)** for Windows 10 or 11, and open it. It needs no administrator
rights. JBrowser isn't code-signed yet, so Windows may say "Windows protected your PC": choose *More info*, then *Run
anyway* ([why](docs/SIGNING.md)).

Or paste this into PowerShell, which skips that warning. It gets the installer from this repository's
[releases](https://github.com/The-JBrowser-Team/JBrowser/releases/latest), checks its SHA-256 fingerprint and opens it
([read the script](install.ps1)):

```powershell
irm https://raw.githubusercontent.com/The-JBrowser-Team/JBrowser/main/install.ps1 | iex
```

After that it [updates itself](docs/AUTO_UPDATE.md). To remove it, use *Settings › Apps › Installed apps* in Windows.

## What's in it

<table>
<tr>
<td width="50%"><img src="site/static/img/shots/stack-1180.webp" alt="Two cards stacked in one column"></td>
<td width="50%"><img src="site/static/img/shots/gallery-1180.webp" alt="The Gallery with every open card"></td>
</tr>
<tr>
<td><b>Cards</b> of any width, next to each other or stacked, up to three in a column.</td>
<td><b>The Gallery</b> shows them all at once: filter, open, close, move.</td>
</tr>
<tr>
<td><img src="site/static/img/shots/lazy-toolbar-1180.webp" alt="The Lazy Toolbar"></td>
<td><img src="site/static/img/shots/reading-1180.webp" alt="An article in reading mode"></td>
</tr>
<tr>
<td><b>The Lazy Toolbar</b> (<kbd>Ctrl</kbd> <kbd>T</kbd>): addresses, searches, open cards, bookmarks, history and over 100 commands in one box.</td>
<td><b>Reading mode</b> (<kbd>F9</kbd>) leaves the article and takes away the rest.</td>
</tr>
</table>

- **Spaces** keep Home and Work apart, each with its own cookies and sign-ins. Incognito spaces keep nothing.
- **Blocking**: ads and trackers (EasyList, EasyPrivacy), phishing and malware pages, tracking in links. Lookups go
  encrypted through Quad9, and pages get less to fingerprint you by.
- **Memory**: cards out of sight stop drawing, and unused ones go to sleep.
- **Also**: an encrypted password manager, protected downloads, history, the Archive of closed cards, user scripts,
  DevTools and a proxy per space.

Everything it does, with all the keyboard shortcuts, is in [docs/FEATURES.md](docs/FEATURES.md).

## Run it from source

With [Python 3.14](https://www.python.org/downloads/) (64-bit) on Windows 10 or 11:

```powershell
git clone https://github.com/The-JBrowser-Team/JBrowser.git
cd JBrowser
py -3.14 tools\update_deps.py          # makes .venv and installs everything; run it again to update
.\.venv\Scripts\python.exe main.py
```

It's written in Python on PyQt6 and Qt WebEngine (Chromium). The [developer docs](https://jbrowser.app/docs/) explain
how it's put together, for every version, with a generated API reference; [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
covers test profiles, debugging and conventions.

| Folder | |
|---|---|
| [`jbrowser/`](jbrowser/README.md) | the app: [`core`](jbrowser/core/README.md), [`models`](jbrowser/models/README.md), [`services`](jbrowser/services/README.md), [`engine`](jbrowser/engine/README.md), [`platform`](jbrowser/platform/README.md), [`ui`](jbrowser/ui/README.md) |
| [`assets/`](assets/README.md), [`installer/`](installer/README.md) | icon and sounds; the Inno Setup script |
| [`tools/`](tools/README.md) | scripts for dependencies, versions, builds and releases |
| [`docs/`](docs/README.md), [`site/`](site/README.md) | guides; the website and its developer docs |

`.\master.ps1` builds the app, the installer and the release zip in one go
([building](docs/BUILDING.md), [releasing](docs/RELEASING.md)).

## Helping

[Report a problem](https://github.com/The-JBrowser-Team/JBrowser/issues/new/choose), or read
[CONTRIBUTING.md](CONTRIBUTING.md) if you'd like to fix one. Please report security problems privately, as described in
[SECURITY.md](SECURITY.md).

## Licence

© 2026 The JBrowser Team. JBrowser is free software under the [GNU General Public License v3.0](LICENSE): use it,
study it, share it, change it, and pass it on under the same licence.

It stands on [PyQt6 and PyQt6-WebEngine](https://www.riverbankcomputing.com/software/pyqt/) (GPL v3),
[Qt 6 and Qt WebEngine](https://www.qt.io/) with [Chromium](https://www.chromium.org/) (LGPL v3, BSD-style),
[cryptography](https://cryptography.io/) (Apache 2.0 or BSD), [requests](https://requests.readthedocs.io/) (Apache 2.0)
and [Mozilla Readability](https://github.com/mozilla/readability) (Apache 2.0, unmodified in
[jbrowser/engine/vendor/readability](jbrowser/engine/vendor/readability)). The sounds are credited in
[assets/sounds/CREDITS.txt](assets/sounds/CREDITS.txt).
