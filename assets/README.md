# `assets/`: files bundled with the app

| File | Purpose | Made by |
|---|---|---|
| `jbrowser.png` | The logo at 512 px: two pages of frosted glass, and the J is the gap between them | rendered in 3D |
| `jbrowser-small.png` | A simpler drawing of it for sizes under 40 px | rendered in 3D |
| `jbrowser.ico` | Window, taskbar, exe and installer icon (16–256 px) | `tools/make_icon.py`, from the two above |
| [`sounds/`](sounds/README.md) | Welcome-screen sound effects | `tools/convert_sounds.py` |

The code finds these through `jbrowser.paths.resource_path("assets", …)`, which works from source and from the built
exe. When you add a file here, also add it to `datas` in [JBrowser.spec](../JBrowser.spec) (and to `--add-data` in
`tools/build_app.ps1` for `-OneFile` builds).
