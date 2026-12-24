# `.github/`: GitHub configuration

> This folder's guide isn't called `README.md` on purpose: GitHub would show it as the repository's front page.

| Path | Purpose |
|---|---|
| `workflows/check.yml` | Every push and pull request: do the patches fit Mozilla's source, do the scripts parse, does the website build? |
| `workflows/installer.yml` | By hand, with a release's tag: installs its setup file on a clean Windows, runs the interface checks on it, photographs its window, uninstalls it |
| `workflows/pages.yml` | Builds the website and publishes it: on pushes to `main` that touch it, and by hand after a release |
| `ISSUE_TEMPLATE/` | The forms for bugs and ideas |
| `pull_request_template.md` | What a pull request asks for |

Releases are built on the team's PC and tested with `installer.yml`:
[Releasing](https://jbrowser.app/docs/latest/build/releasing.html). After publishing one, start **Website** by hand. A
release event can't do that: it runs on the tag, and the `github-pages` environment only deploys from `main`.
