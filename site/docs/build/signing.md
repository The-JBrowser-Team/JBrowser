---
title: Code signing
description: Why Windows warns about JBrowser, and what will change that.
---

JBrowser's setup file isn't signed. Windows SmartScreen therefore says "Windows protected your PC" until enough people
have run that exact file. Every release starts from zero again.

A certificate that Windows trusts ends that. The ways to get one:

| | |
|---|---|
| [SignPath Foundation](https://signpath.org/) | Free for open-source projects, but only signs what was built on GitHub's machines. A Firefox build doesn't fit on the free ones, so JBrowser 3 would need larger, paid runners. |
| [Azure Artifact Signing](https://azure.microsoft.com/en-us/products/artifact-signing) | A monthly fee. Needs an identity check, and isn't open to every country. |
| A certificate authority | A yearly fee, with the key on a hardware token. |
| [Microsoft Store](microsoft-store.md) | Microsoft signs what it distributes there. |

Whoever signs first should sign from then on: the reputation belongs to the certificate, and changing it starts over.
JBrowser never ships a self-signed certificate, which would only look like a signature.

Until then, compare the checksum. It's beside every file on the [releases page]({{repo_url}}/releases):

```powershell
Get-FileHash .\JBrowser-{{version}}-Setup.exe
```

`install.ps1` does that for you.
