---
title: Coming from JBrowser 2
description: JBrowser 3 is a new program on Firefox's engine. What moves over, and what changed.
---

JBrowser 3 is a new program, on Firefox's engine instead of Chromium's. It installs **beside** JBrowser 2 and doesn't
touch it, so you can go back whenever you like.

JBrowser 2 doesn't install it by itself: its updater shows that there's a new version and opens the download page.

## Bring everything along

The welcome offers it, and *Settings › JBrowser › Import* has it at any time:

- spaces with their proxies, and the cards that were open, at their widths
- bookmarks, history and favourites
- passwords. If you had set a master password, JBrowser asks for it once
- user scripts and styles, and settings

You'll have to sign in to sites again: cookies don't move over. Nothing in JBrowser 2's folder is changed.

## What's different

| | JBrowser 2 | JBrowser 3 |
|---|---|---|
| Engine | Chromium, through Qt | Firefox ESR |
| Extensions | None | Firefox's, from [addons.mozilla.org](https://addons.mozilla.org/) |
| Blocking | Its own filter engine | uBlock Origin |
| Look | Frosted, painted by JBrowser | Windows' Acrylic or Mica |
| Incognito | A space | A window |
| Installs to | Your user folder | Program Files (Windows asks for permission) |
| Updates | Installs them itself | Shows a button when there's one |

## Removing JBrowser 2

Once you've brought everything along, remove *JBrowser* version 2 in *Settings › Apps › Installed apps*. JBrowser 2 no
longer gets updates, and that includes security fixes for its engine.
