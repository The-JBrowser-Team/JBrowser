---
title: How it's put together
nav_title: Overview
description: What is Firefox, what is JBrowser, and where each part lives.
---

JBrowser is Firefox ESR with another interface around the pages. The engine, the sandbox, the password manager, sync and
extensions are Firefox's, unchanged. The canvas, the spaces, the sidebar, the Lazy Toolbar and the look are JBrowser's:
JavaScript and CSS that run in the browser window.

| Path | What |
|---|---|
| [`src/`](source:src/) | JBrowser's files, at their path in the Firefox folder |
| [`patches/`](source:patches/) | One small patch per changed Firefox file |
| [`jb.py`](source:jb.py) | Puts both into the Firefox folder, and makes patches from changes there |
| [`mozconfig`](source:mozconfig) | The build's settings |
| [`brand/`](source:brand/) | The logo, a small renderer for frosted glass, and everything cut from it |
| [`tests/`](source:tests/) | Checks that drive a headless JBrowser |
| [`dev/`](source:dev/) | Helpers for building |

## The interface

All in [`src/browser/base/content/jbrowser/`](source:src/browser/base/content/jbrowser/):

| File | What |
|---|---|
| `main.js` | Loads the rest; the panels that are rarely needed only when they're first used |
| `canvas.js` | Cards side by side, stacks, dragging, the overview strip |
| `spaces.js`, `sidebar.js`, `favourites.js` | Spaces, the sidebar, the favourite tiles |
| `lazy.js`, `commands.js`, `hotkeys.js` | The Lazy Toolbar, every command, the shortcut sheet |
| `gallery.js` | All cards at once |
| `look.js`, `jbrowser.css` | The material, and the glass on top of it |
| `settings.js`, `welcome.js`, `newcard.js` | JBrowser's settings, the welcome, the new card page |
| `memory.js` | Puts cards to sleep |
| `JBrowserGlobal.sys.mjs` | What all windows share: proxies, download protection, user scripts, the update check |
| `JBImport.sys.mjs` | The import from JBrowser 2 |

A **card** is a Firefox tab, and a **space** is a Firefox container. That keeps everything that works with tabs and
containers working: sessions, extensions, sync.

Every feature adds its actions to one list, `JBCommands` in `commands.js`. The Lazy Toolbar, the shortcuts, the shortcut
sheet and [Commands](../reference/commands.md) are all made from it.
