---
title: Privacy
description: What JBrowser blocks, what it sends, and what it can't do yet.
---

## What it does

- **Ads and trackers** are blocked by [uBlock Origin](https://github.com/gorhill/uBlock), which comes with JBrowser and
  updates its lists itself. Its button is beside the address bar.
- **Strict tracking protection** from Firefox: trackers, cross-site cookies, cryptominers and known fingerprinters, and
  tracking parts are cut from links.
- **Secure DNS** through [Quad9](https://quad9.net/), which also refuses addresses known for malware.
- **HTTPS first**, and sites are asked not to sell or share your data (Global Privacy Control).
- **Downloads** that can run programs wait until you choose *Keep* or *Delete*. *Strict* deletes them, *Off* leaves them
  alone.
- **Passwords** go in Firefox's password manager, which can have a primary password.

Firefox's *resist fingerprinting* mode is off on purpose. It changes your time zone and window size, and breaks many
sites.

## What it sends

JBrowser has no telemetry, no studies, no sponsored content and no crash reports. It does connect to:

| Who | Why | Turn it off |
|---|---|---|
| Quad9 | Looks up the addresses you open | *Settings › Privacy & Security › DNS over HTTPS* |
| Your search engine | Suggestions while you type in the address bar | *Settings › Search* |
| GitHub | Is there a newer JBrowser? Once a day | *Settings › JBrowser › Privacy* |
| uBlock Origin's list servers | New filter lists | uBlock Origin's settings |
| Mozilla | Security data (withdrawn certificates, tracker lists, bad add-ons), add-on updates, push messages | `about:config` |
| Cisco and Google | The video modules OpenH264 and Widevine | *about:addons › Plugins* |
| Mozilla | Firefox Sync, only if you sign in to it | Don't sign in |

The [privacy policy](https://jbrowser.app/privacy/) names every server.

## What it can't do yet

Firefox's own warnings about phishing and malware need a key from Google, which JBrowser doesn't have. Until then
uBlock Origin's lists and Quad9 do that job. They're good, but they know fewer pages.
