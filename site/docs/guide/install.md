---
title: Installing JBrowser
nav_title: Install, update, remove
description: Download JBrowser, start it, keep it up to date, and remove it.
---

1. [Download JBrowser](https://jbrowser.app/download/) and open the file.
2. JBrowser isn't code-signed yet, so Windows may say "Windows protected your PC". Choose *More info*, then *Run
   anyway*. ([Why](../build/signing.md).)
3. Windows asks for permission, because JBrowser installs to `C:\Program Files\JBrowser`, for everyone on the PC.

It needs 64-bit Windows 10 or 11. The first start shows a short welcome: the look, four things worth knowing, and what
to bring along from another browser.

## With one command

Paste this into PowerShell. It fetches the newest setup file, checks its SHA-256 fingerprint and opens it
([read the script]({{repo_url}}/blob/main/install.ps1)):

```powershell
irm https://raw.githubusercontent.com/The-JBrowser-Team/JBrowser/main/install.ps1 | iex
```

To install without any questions, run the setup file with `/S`.

## Without installing

`JBrowser-{{version}}-portable.zip` on the [release page]({{repo_url}}/releases/latest) holds the same JBrowser. Unpack
it anywhere and start `jbrowser\jbrowser.exe`. Your data still goes to your Windows profile, not into that folder.

## Updates

Once a day JBrowser asks GitHub whether there is a newer version. If there is, **Update** appears in the sidebar and
takes you to the download page. Install the new version over the old one; your cards, spaces and settings stay.

*Settings › JBrowser › Privacy › Look for updates* turns the question off, and *Check for updates* in the
[Lazy Toolbar](lazy-toolbar.md) asks right away.

## Where your data is

`%APPDATA%\Mozilla\JBrowser` holds your profile (the outer folder is where Firefox-based browsers keep theirs). Copying
that folder while JBrowser is closed is a backup.

## Removing it

Use *Settings › Apps › Installed apps* in Windows. Your profile stays until you delete its folder.
