# `tools/`

| Tool | What it does |
|---|---|
| `build_site.py` | Builds the website from `site/`, `CHANGELOG.md` and every release's tag. `--serve`, `--quick`, `--offline`, `--out DIR` |
| `site_screenshots.py` | Photographs the real JBrowser for the website, on the real screen. About two minutes; leave the mouse alone meanwhile |
| `indexnow.py` | Tells search engines about the pages after a deploy (run by `pages.yml`) |

What builds JBrowser itself is in the repository's root (`jb.py`, `mozsh.ps1`, `mozconfig`) and in `dev/`:
[Set up and build](https://jbrowser.app/docs/latest/build/setup.html).
