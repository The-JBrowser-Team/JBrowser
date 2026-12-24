---
title: The website
description: How jbrowser.app is built, and how its pictures are taken.
---

[`tools/build_site.py`](source:tools/build_site.py) turns [`site/`](source:site/) into plain HTML. There is no tracking,
no web font from elsewhere, and nothing to install on the server.

```powershell
python -m pip install -r requirements-site.txt
python tools\build_site.py --serve
```

`--quick` builds only the newest release's documentation, in a few seconds. A push to `main` that touches the site
publishes it (**Actions › Website**).

| Folder | |
|---|---|
| `site/templates`, `site/static` | The pages and their styles and scripts |
| `site/pages` | Privacy, code signing policy |
| `site/docs` | This documentation |
| `site/docs-2` | The documentation of JBrowser 1 and 2, which was another program |

A page can differ between versions with `<!--! if >= 3.1.0 -->` … `<!--! endif -->`. Each release's documentation is built
from its own tag's code, so [Commands](../reference/commands.md) and [Settings](../reference/settings.md) stay true.
Broken links fail the check at the end.

## Pictures

[`tools/site_screenshots.py`](source:tools/site_screenshots.py) opens the real JBrowser on the real screen and
photographs it at exactly twice the size, with a backdrop of its own behind the window: Acrylic shows what's behind, and
that shouldn't be your desktop. It takes about a minute and a screen of at least 2880 × 1800. Leave the mouse alone
meanwhile, and look at every picture afterwards.

The logo and everything made from it come from `brand/`: `brand/brand.py --site .` writes the website's copies.
