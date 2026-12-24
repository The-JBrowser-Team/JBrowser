---
title: The glass
description: Windows' materials, JBrowser's plates on top, and rules that keep them fast.
---

The window's background is Windows' own Acrylic or Mica. Everything on it is a plate with a lit upper edge, a darker
lower one and a shadow: that's what makes it look like glass with a thickness. The values are variables at the top of
[`jbrowser.css`](source:src/browser/base/content/jbrowser/jbrowser.css).

Rules we learned the hard way:

- An element with `backdrop-filter` must not sit inside another stacking context (`filter`, `opacity`, `isolation`,
  `transform`…). It would blur that element's own content instead of what's behind it.
- Don't blur over parts of the window that are see-through. The blurred copy is see-through as well, and the sharp
  original shows through it. The Gallery clears the window instead.
- Blur at most 32 px. For more, the engine shrinks the picture first, which leaves ghost edges.
- Move things with `transform` and `opacity` only.
- Follow `prefers-reduced-motion`.

## The logo

Two pages of frosted glass side by side; the gap between them is a J. It's rendered, not drawn:
[`brand/glass.html`](source:brand/glass.html) traces light through the shapes, and `brand/brand.py` cuts every icon,
installer picture and website picture from the results.
