<p align="center">
  <a href="https://jbrowser.app/"><img src="src/browser/branding/jbrowser/default256.png" width="180" alt="JBrowser"></a>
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

JBrowser is a web browser for Windows that puts pages side by side on one long canvas, instead of behind tabs. Since
version 3 it runs on Firefox's engine.

![Two pages side by side in JBrowser, a map and a travel guide, with the sidebar on the left](site/static/img/shots/home-2400.webp)

Don't take our word for it: there's [a working model you can pull apart](https://jbrowser.app/#try) on the website.

## Download

**[Download JBrowser](https://jbrowser.app/download/)** for 64-bit Windows 10 or 11, and open it. JBrowser isn't
code-signed yet, so Windows may say "Windows protected your PC": choose *More info*, then *Run anyway*
([why](https://jbrowser.app/docs/latest/build/signing.html)).

Or paste this into PowerShell. It gets the setup file from this repository's
[releases](https://github.com/The-JBrowser-Team/JBrowser/releases/latest), checks its SHA-256 fingerprint and opens it
([read the script](install.ps1)):

```powershell
irm https://raw.githubusercontent.com/The-JBrowser-Team/JBrowser/main/install.ps1 | iex
```

**Coming from JBrowser 2?** JBrowser 3 installs beside it and
[brings your things along](https://jbrowser.app/docs/latest/guide/from-jbrowser-2.html).

## What's in it

<table>
<tr>
<td width="50%"><img src="site/static/img/shots/stack-1280.webp" alt="Two cards stacked in one column, a third beside them"></td>
<td width="50%"><img src="site/static/img/shots/gallery-1280.webp" alt="The Gallery with every open card"></td>
</tr>
<tr>
<td><b>Cards</b> of any width, next to each other or stacked, up to three in a column.</td>
<td><b>The Gallery</b> shows them all at once: filter, open, close.</td>
</tr>
<tr>
<td><img src="site/static/img/shots/lazy-toolbar-1280.webp" alt="The Lazy Toolbar"></td>
<td><img src="site/static/img/shots/reading-1280.webp" alt="An article in reading mode"></td>
</tr>
<tr>
<td><b>The Lazy Toolbar</b> (<kbd>Ctrl</kbd> <kbd>T</kbd>): addresses, searches, open cards, bookmarks, history and every command in one box.</td>
<td><b>Reading mode</b> (<kbd>F9</kbd>) leaves the article and takes away the rest.</td>
</tr>
</table>

- **Spaces** keep Home and Work apart, each with its own cookies, sign-ins and proxy.
- **Blocking**: uBlock Origin is in the box, with strict tracking protection and secure DNS through Quad9.
- **No** telemetry, sponsored content, AI chatbot or crash reports.
- **The look**: Windows' own Acrylic or Mica, dark or light, with a tint if you like.
- **Firefox's** extensions, password manager, developer tools and security fixes.

[All commands and shortcuts](https://jbrowser.app/docs/latest/reference/commands.html)

## Build it

This repository holds JBrowser's side: its own files in [`src/`](src), small [`patches/`](patches) to Firefox's, and
the scripts that put both into Mozilla's source. The Firefox release it's based on is in
[`FIREFOX_VERSION`](FIREFOX_VERSION).

[Set up and build](https://jbrowser.app/docs/latest/build/setup.html) takes you from nothing to a running JBrowser.
[How it's put together](https://jbrowser.app/docs/latest/how/overview.html) says what each file does.

| | |
|---|---|
| [`src/`](src), [`patches/`](patches) | JBrowser, at its place in the Firefox folder; one patch per changed Firefox file |
| [`jb.py`](jb.py), [`mozconfig`](mozconfig), [`mozsh.ps1`](mozsh.ps1), [`dev/`](dev) | building |
| [`tests/`](tests) | checks that drive a headless JBrowser |
| [`brand/`](brand) | the logo, rendered in frosted glass, and everything cut from it |
| [`site/`](site), [`tools/`](tools) | the website with the documentation, and what builds it |

JBrowser 1 and 2 were another program, written in Python on Qt. Their source is on the
[`legacy-pyqt6`](https://github.com/The-JBrowser-Team/JBrowser/tree/legacy-pyqt6) branch.

## Helping

[Report a problem](https://github.com/The-JBrowser-Team/JBrowser/issues/new/choose), or read
[CONTRIBUTING.md](CONTRIBUTING.md) if you'd like to fix one. Please report security problems privately, as described in
[SECURITY.md](SECURITY.md).

## Licence

© 2026 The JBrowser Team. JBrowser's own files are free software under the [GNU General Public License v3.0](LICENSE)
or later: use it, study it, share it, change it, and pass it on under the same licence. Firefox and the changes to its
files in `patches/` are under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/).
[uBlock Origin](https://github.com/gorhill/uBlock) is under the GPL v3.

Firefox and Mozilla are trademarks of the Mozilla Foundation. JBrowser is not made or endorsed by Mozilla.
