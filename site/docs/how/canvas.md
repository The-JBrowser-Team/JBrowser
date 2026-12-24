---
title: Inside the canvas
description: How cards are laid out, moved and kept awake.
---

Firefox shows one tab's panel at a time. `canvas.js` lays the panels of the active space out in a CSS grid instead: one
column per card or stack, its width in percent of the canvas, and 60 thin rows that the cards of a stack share.

What a card remembers is on its tab, and is saved with Firefox's session:

| Attribute | |
|---|---|
| `jb-width` | Its column's width in percent |
| `jb-stack` | The id of its stack. Neighbours with the same id share a column |
| `jb-height` | Its share of the stack's height |

## Awake or not

Firefox lets background tabs rest. On the canvas, every card that's on screen is awake, watched with an
`IntersectionObserver`; a card scrolled out of sight rests like a background tab. After 30 minutes unseen, `memory.js`
unloads it.

## Motion

A change is laid out **once**. Then the cards glide from where they were to where they are, with `transform` and
`clip-path` only. A page is never laid out again during an animation, which is what makes it smooth with heavy pages.
With Windows' animations off, nothing glides.
