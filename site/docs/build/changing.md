---
title: Changing something
description: Which file to edit, and what to run afterwards.
---

| To change | Edit | Then |
|---|---|---|
| The interface | `src/browser/base/content/jbrowser/` | `jb.py sync`, `./mach build faster` |
| Default settings | `src/browser/app/profile/jbrowser.js` | the same |
| A file of Firefox's | `jb.py track <path>` first, then the file in the Firefox folder | `jb.py patches`, `./mach build faster` |
| Firefox's C++ | the same | `jb.py patches`, `./mach build` |
| A new file | also name it in the folder's `jar.mn` | `./mach build-backend -b FasterMake`, `./mach build faster` |
| The logo and pictures | `brand/` | `brand/brand.py`, `jb.py sync`, `./mach build` |

```powershell
C:\mozilla-build\python3\python.exe jb.py sync
powershell -NoProfile -ExecutionPolicy Bypass -File mozsh.ps1 "./mach build faster"
```

`build faster` takes seconds; it only packs scripts, styles and pictures.

## Keep patches small

Every patched line is one that can break with the next Firefox release. JBrowser's code goes into its own files; a
patch only loads them, or removes something of Firefox's. `jb.py status` lists what's patched.

## Look before you push

Run the [tests](tests.md). For anything you can see, look at it in dark and light, in a narrow window, and with
Windows' animations off.
