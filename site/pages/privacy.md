---
title: Privacy policy
lead: JBrowser collects nothing about you. Here is every connection it makes by itself, and how to turn each off.
description: What JBrowser sends over the network by itself, to whom, and how to switch it off.
---

This is about JBrowser 3. JBrowser has no account of its own, no analytics and no telemetry. The JBrowser Team receives
nothing about you or what you do in JBrowser. Your history, bookmarks, passwords, cookies and settings stay on your
computer, in your Windows user folder.

The websites you visit see what any browser shows them. Beyond that, JBrowser connects to these services by itself. Like
every server on the internet, they see your IP address.

**Secure DNS.** Quad9 looks up the websites you open, over an encrypted connection, so it receives their names. If it
can't be reached, Windows does it instead. Turn it off: *Settings › Privacy & Security › DNS over HTTPS*.
`dns.quad9.net`

**Your search engine** (Google, unless you change it) receives what you search for, and what you type in the address bar,
for its suggestions. Not in incognito windows, and not from the Lazy Toolbar. Turn suggestions off: *Settings › Search*.

**The update check** asks GitHub once a day for our newest release. Turn it off: *Settings › JBrowser › Privacy*.
`api.github.com`

**Filter lists** for uBlock Origin are downloaded every few days. The addresses you visit are compared with them on your
computer. Turn it off: uBlock Origin's settings. `ublockorigin.github.io` `ublockorigin.pages.dev` `cdn.jsdelivr.net`
`pgl.yoyo.org` `curbengh.github.io` `publicsuffix.org`

**Security data** comes from Mozilla: withdrawn certificates, tracker lists, bad add-ons, fixes for single websites. These
are downloads that say nothing about you. `firefox.settings.services.mozilla.com`
`firefox-settings-attachments.cdn.mozilla.net` `content-signature-2.cdn.mozilla.net`

**Add-on updates** tell Mozilla once a day which add-ons you have, and their versions. Turn it off: the gear in
*about:addons*. `versioncheck-bg.addons.mozilla.org` `services.addons.mozilla.org`

**Push messages** keep a connection to Mozilla open, over which websites you've allowed can send you notifications. Turn
it off: `dom.push.connection.enabled` in *about:config*. `push.services.mozilla.com`

**Video modules** are downloaded after the first start: OpenH264 from Cisco for video calls, and Widevine from Google for
films with copy protection. Turn them off: *about:addons › Plugins*. `aus5.mozilla.org` `ciscobinary.openh264.org`
`update.googleapis.com` `edgedl.me.gvt1.com`

We made this list by recording what a fresh copy of JBrowser 3.0.0 contacts after its first start.

Firefox Sync is there if you want it, and does nothing until you sign in. What you sync goes to Mozilla, encrypted, under
[Mozilla's privacy notice](https://www.mozilla.org/privacy/firefox/).

By default JBrowser also asks websites not to sell or share your data (*Global Privacy Control*), keeps cookies apart from
site to site, blocks known trackers and cuts tracking parts from links.

## Your data

Everything JBrowser stores is in `%APPDATA%\Mozilla\JBrowser`, and its cache in `%LOCALAPPDATA%\Mozilla\JBrowser`.
*Settings › Privacy & Security* clears it selectively. Uninstalling JBrowser leaves these folders, so delete them
yourself if you want everything gone.

## This website

jbrowser.app has no cookies and no analytics. It remembers in your browser whether you chose dark or light, and asks
GitHub for the newest version. GitHub hosts the website and the downloads, and sees your IP address
([GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)).

## Changes

This policy changes only with JBrowser itself; each change is listed in the
[changelog](../changelog/index.html). Questions: [open an issue](https://github.com/The-JBrowser-Team/JBrowser/issues).
JBrowser 1 and 2 connected to other services; the documentation of those versions lists them.
