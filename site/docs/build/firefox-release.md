---
title: A new Firefox release
description: Moving JBrowser to the next Firefox ESR, for its security fixes.
---

JBrowser follows Firefox **ESR**, the release that gets security fixes for about a year without new features. A new one
appears roughly every four weeks, and JBrowser should follow within days.
[Mozilla's list](https://www.mozilla.org/en-US/firefox/releases/) and
[`product-details`](https://product-details.mozilla.org/1.0/firefox_versions.json) (`FIREFOX_ESR`) say which is newest.

1. Put the version in [`FIREFOX_VERSION`](source:FIREFOX_VERSION), for example `153.10.0esr`.
2. Move the old `C:\mozilla-source\firefox` and `C:\mozilla-source\pristine` aside, and unpack the new source archive as
   in [Set up and build](setup.md).
3. `jb.py apply`. A patch that no longer fits is named: fix that file in the Firefox folder, then `jb.py patches`.
4. `dev\fetch_pgo.ps1`, because the optimisation profile belongs to one release.
5. `./mach build`, then the [tests](tests.md), then a [release](releasing.md).

After changing optimisation or Rust flags, delete `obj-jbrowser\x86_64-pc-windows-msvc\release\gkrust*` first. The
build doesn't notice that change itself, and linking fails with "Invalid record".
