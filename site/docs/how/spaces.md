---
title: Inside spaces
description: Spaces are Firefox containers, with a proxy of their own.
---

Each space is a Firefox **container**: cookies, storage, cache and sign-ins are kept apart by the engine itself. Home is
the container every tab is in by default. The list of spaces is the setting `jbrowser.spaces`.

A window shows one space at a time. The other spaces' tabs are hidden, not closed. A link opened from a card stays in
that card's space, because it stays in its container.

## Proxies

A filter in `JBrowserGlobal.sys.mjs` looks at which container a request comes from and hands it that space's proxy.
Passwords for proxies are in the password manager.

## Incognito

Firefox keeps private browsing per window, so an incognito space is a private window. It's always black, whatever the
look.
