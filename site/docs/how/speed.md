---
title: Speed
description: How JBrowser is optimised, and how to measure it.
---

JBrowser is built the way Firefox's own releases are: with **profile-guided optimisation**, using the profile Mozilla
recorded for the same release (`dev/fetch_pgo.ps1`), and **link-time optimisation**. Panels that are rarely used load
when they're first opened.

`JB_FAST_BUILD=1` leaves both optimisations out, for quicker builds while working on C++.

## Measure it

```powershell
python tests\measure.py OLD\jbrowser.exe NEW\jbrowser.exe
```

The two builds take turns, and the numbers are medians. The step to optimised builds, on the team's PC on 24 December
2026, four runs each:

| | Before | After | |
|---|---:|---:|---:|
| First picture | 358 ms | 327 ms | −9 % |
| Window ready | 441 ms | 397 ms | −10 % |
| Laying out a large page | 98.5 ms | 52 ms | −47 % |
| Building elements | 112 ms | 72 ms | −36 % |
| Reading HTML | 39 ms | 25.5 ms | −35 % |
| Styles | 58.5 ms | 40.5 ms | −31 % |

Both columns are JBrowser 3. They say nothing about other browsers.
