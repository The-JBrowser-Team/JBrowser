# `site/`: jbrowser.app

[`tools/build_site.py`](../tools/build_site.py) builds it and
[`pages.yml`](../.github/workflows/pages.yml) publishes it on every push to `main` that touches it.

| Path | |
|---|---|
| `templates/` | The pages, with `{{ value }}` and `{% include file %}` |
| `static/` | Styles, scripts, pictures. `img/shots/` comes from [`tools/site_screenshots.py`](../tools/site_screenshots.py), the logo from [`brand/`](../brand) |
| `pages/` | Privacy, code signing policy |
| `docs/` | The documentation of JBrowser 3, and `nav.json`, its order. `commands.json` comes from [`tests/dump_commands.py`](../tests/dump_commands.py) |
| `docs-2/` | The documentation of JBrowser 1 and 2 |

```powershell
python -m pip install -r requirements-site.txt
python tools\build_site.py --serve          # --quick: only the newest documentation
```

More in [The website](https://jbrowser.app/docs/latest/build/website.html).
