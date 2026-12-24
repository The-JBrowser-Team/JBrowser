---
title: Code signing policy
lead: JBrowser's programs aren't signed yet. Here is how releases are made, and how to check that yours is ours.
description: How JBrowser releases are made, who approves them, and how to check a download.
---

## Not signed yet

Windows SmartScreen may show "Windows protected your PC" for a downloaded setup file. We don't use a self-signed
certificate, because it would only look like a signature. The
[documentation](../docs/latest/build/signing.html) says what a real one takes.

## Check your download

Every file on [GitHub Releases](https://github.com/The-JBrowser-Team/JBrowser/releases) has its SHA-256 fingerprint
beside it. In PowerShell:

    Get-FileHash .\JBrowser-3.0.0-Setup.exe

The [one-line install](../download/index.html) does this for you.

## How a release is made

- It's built from the source code in [the repository](https://github.com/The-JBrowser-Team/JBrowser), on top of
  Mozilla's official Firefox ESR source. This happens on the team's own PC: a Firefox build is too big for GitHub's free
  machines.
- The finished setup file is installed, checked and uninstalled on a clean Windows machine at GitHub before it's
  published. The [logs are public](https://github.com/The-JBrowser-Team/JBrowser/actions/workflows/installer.yml).
- A published file is never replaced. A change means a new version.

## Who

[The JBrowser Team](https://github.com/The-JBrowser-Team), a small group of developers, reviews every change from others
and approves every release.

## Report a problem

If a JBrowser program does something it shouldn't, tell us privately as described in the
[security policy](https://github.com/The-JBrowser-Team/JBrowser/blob/main/SECURITY.md).
