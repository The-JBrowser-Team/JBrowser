---
title: Tests
description: Checks that drive a real JBrowser without touching your screen.
---

```powershell
$env:JB_EXE = 'C:\mozilla-source\firefox\obj-jbrowser\dist\bin\jbrowser.exe'
python tests\ui_check.py
```

It needs Python 3.12 or newer and nothing else. JBrowser runs headless, in several copies side by side, each with a
throwaway profile. Nothing shows on the screen, and your mouse and keyboard stay yours. All of it takes about 15 seconds.
Name a group to run only that one: `canvas`, `panels`, `spaces`, `pages`, `session`.

| File | What |
|---|---|
| [`tests/ui.py`](source:tests/ui.py) | Starts and drives a headless JBrowser: scripts, keys, mouse, pictures |
| [`tests/ui_check.py`](source:tests/ui_check.py) | The checks |
| [`tests/measure.py`](source:tests/measure.py) | Compares the speed of two builds |
| [`tests/dump_commands.py`](source:tests/dump_commands.py) | Writes the list for [Commands](../reference/commands.md) |
| [`tests/marionette.py`](source:tests/marionette.py) | Talks to Firefox's remote control |

## On GitHub

- **Check** runs on every push: do the patches still fit Mozilla's source, and do the scripts parse?
- **Setup file** is started by hand for a release: it installs JBrowser on a clean Windows, runs the checks above on the
  installed copy, photographs its window and uninstalls it.
