/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// The Gallery (Ctrl+Shift+G): step back from the canvas and see every card of the space, or of all spaces, at once.
// The cards on screen shrink into their places in it, and the one you choose grows back into its place on the canvas.
// Type to filter, arrows and Enter to choose, Delete closes a card. Pictures are of the pages as they are now; a card
// that is asleep shows its icon. Loaded the first time it's used (main.js).

var JBGallery = {
  HTML: "http://www.w3.org/1999/xhtml",
  _el: null,
  _tiles: [], // [{ tab, tile, picture }]
  allSpaces: false,

  h(tag, cls, text) {
    const el = document.createElementNS(this.HTML, tag);
    if (cls) {
      el.className = cls;
    }
    if (text) {
      el.textContent = text;
    }
    return el;
  },

  _build() {
    const overlay = this.h("div", "jb-overlay");
    overlay.id = "jb-gallery";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Gallery");
    overlay._jbClose = () => this.close(null, true);
    this.back = this.h("div", "jb-gallery-back");
    const bar = this.h("div", "jb-gallery-bar");
    this.badge = this.h("span");
    this.badge.style.display = "contents";
    this.title = this.h("span", "jb-gallery-title");
    this.filter = this.h("input", "jb-gallery-filter");
    this.filter.placeholder = "Find a card";
    this.filter.addEventListener("input", () => this._applyFilter());
    this.scope = this.h("button", "jb-button");
    this.scope.addEventListener("click", () => {
      this.allSpaces = !this.allSpaces;
      this.render();
    });
    const close = this.h("button", "jb-icon-button jb-close-button");
    close.title = "Close (Esc)";
    close.addEventListener("click", () => this.close());
    bar.append(this.badge, this.title, this.filter, this.scope, close);
    this.grid = this.h("div", "jb-gallery-grid");
    overlay.append(this.back, bar, this.grid);
    overlay.addEventListener("mousedown", e => {
      if ([overlay, this.grid, this.back].includes(e.target)) {
        this.close();
      }
    });
    overlay.addEventListener("keydown", e => this._onKey(e));
    document.documentElement.appendChild(overlay);
    this._el = overlay;
  },

  get isOpen() {
    return JBOverlay.isOpen(this._el);
  },

  toggle() {
    this.isOpen ? this.close() : this.open();
  },

  async open() {
    if (!this._el) {
      this._build();
    }
    this.filter.value = "";
    JBOverlay.show(this._el);
    this._el.style.visibility = "hidden"; // laid out, but not shown until it can start moving
    const painted = this.render();
    this.filter.focus();
    const onCanvas = this._tiles.filter(({ tab }) => this._cardRect(tab));
    // The pictures of the cards on screen: worth a moment's wait, not more.
    await Promise.race([Promise.all(onCanvas.map(t => painted.get(t.tab))), new Promise(r => setTimeout(r, 90))]);
    this._el.style.removeProperty("visibility");
    if (!this.isOpen) {
      return;
    }
    document.documentElement.setAttribute("jb-gallery", ""); // the rest of the window clears (jbrowser.css)
    if (JBCanvas.still) {
      return;
    }
    this.back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    this.grid.classList.add("flying"); // not clipped to the grid on the way
    const flights = this._tiles.map(({ tab, tile }) => {
      const from = this._cardRect(tab);
      return from ? this._fly(tile, from, false)
                  : tile.animate([{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }],
                                 { duration: 260, easing: JBCanvas.EASE });
    });
    await Promise.allSettled(flights.map(f => f.finished));
    this.grid.classList.remove("flying");
  },

  /** Back to the canvas; with ``chosen`` (a tab), to that card. */
  async close(chosen = null, instant = false) {
    if (!this.isOpen || this._closing) {
      return;
    }
    if (chosen) {
      JBSpaces._goTo(chosen);
    }
    document.documentElement.removeAttribute("jb-gallery");
    if (!instant && !JBCanvas.still) {
      this._closing = true;
      document.body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
      // Once the canvas shows the chosen card, every tile whose card is on screen goes back to it.
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const flights = [];
      this.grid.classList.toggle("flying", !this.grid.scrollTop);
      for (const { tab, tile } of this._tiles) {
        const to = this._cardRect(tab);
        if (to && !tile.hidden) {
          flights.push(this._fly(tile, to, true));
        } else {
          tile.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
        }
      }
      flights.push(this.back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease-in", fill: "forwards" }));
      await Promise.race([Promise.allSettled(flights.map(f => f.finished)), new Promise(r => setTimeout(r, 400))]);
      this._closing = false;
    }
    JBOverlay.hide(this._el, true);
    for (const a of this._el.getAnimations({ subtree: true })) {
      a.cancel();
    }
    this.grid.classList.remove("flying");
    this.grid.replaceChildren(); // the pictures aren't kept
    this._tiles = [];
    gBrowser.selectedBrowser.focus();
  },

  /** Where a card is on the canvas, if any of it is on screen. */
  _cardRect(tab) {
    const panel = tab.linkedPanel && document.getElementById(tab.linkedPanel);
    if (!panel || tab.hidden || !(JBCanvas.active ? panel.classList.contains("jb-card") : tab.selected)) {
      return null;
    }
    const rect = panel.getBoundingClientRect();
    const view = gBrowser.tabpanels.getBoundingClientRect();
    return rect.right > view.left + 8 && rect.left < view.right - 8 ? rect : null;
  },

  _fly(tile, card, leaving) {
    const at = tile.getBoundingClientRect();
    const away = { transform: `translate(${card.left - at.left}px, ${card.top - at.top}px) scale(${card.width / at.width}, ${card.height / at.height})`,
                   transformOrigin: "0 0", zIndex: 1 };
    const here = { transform: "none", transformOrigin: "0 0", zIndex: 1 };
    return tile.animate(leaving ? [here, away] : [away, here],
                        { duration: leaving ? 260 : 340, easing: JBCanvas.EASE, fill: leaving ? "forwards" : "none" });
  },

  _onKey(event) {
    const shown = this._tiles.filter(t => !t.tile.hidden);
    const at = shown.findIndex(t => t.tile == document.activeElement);
    if (event.key == "Escape") {
      event.preventDefault();
      this.close();
    } else if (event.key == "Enter" && document.activeElement == this.filter) {
      event.preventDefault();
      if (shown.length) {
        this.close(shown[0].tab);
      }
    } else if (event.key == "Delete" && at >= 0) {
      event.preventDefault();
      this._closeCard(shown[at]);
      (shown[at + 1] || shown[at - 1])?.tile.focus();
    } else if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      if (at < 0) {
        if (event.key == "ArrowDown") {
          event.preventDefault();
          shown[0]?.tile.focus();
        }
        return;
      }
      event.preventDefault();
      if (event.key == "ArrowLeft" || event.key == "ArrowRight") {
        shown[at + (event.key == "ArrowRight" ? 1 : -1)]?.tile.focus();
        return;
      }
      // The nearest tile in the next row up or down.
      const me = shown[at].tile.getBoundingClientRect();
      const down = event.key == "ArrowDown";
      let best = null;
      for (const { tile } of shown) {
        const r = tile.getBoundingClientRect();
        const dy = down ? r.top - me.top : me.top - r.top;
        if (dy > 4) {
          const score = dy * 10 + Math.abs(r.left - me.left);
          if (!best || score < best.score) {
            best = { tile, score };
          }
        }
      }
      best ? best.tile.focus() : !down && this.filter.focus();
    }
  },

  _closeCard(entry) {
    gBrowser.removeTab(entry.tab, { animate: false });
    if (!entry.tab.closing && entry.tab.isConnected) {
      return; // the page asked to stay
    }
    this._tiles = this._tiles.filter(t => t != entry);
    const before = new Map(this._tiles.map(t => [t.tile, t.tile.getBoundingClientRect()]));
    entry.tile.remove();
    if (!JBCanvas.still) {
      for (const [tile, from] of before) {
        const to = tile.getBoundingClientRect();
        if (from.left != to.left || from.top != to.top) {
          tile.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }],
                       { duration: 260, easing: JBCanvas.EASE });
        }
      }
    }
    if (!this._tiles.length) {
      this.render();
    }
  },

  /** Lay the cards out; gives a map of tab -> a promise for its picture. */
  render() {
    const space = JBSpaces.active;
    const all = this.allSpaces && !JBSpaces.privateWindow;
    const tabs = gBrowser.tabs.filter(t => !t.closing && !t.pinned && (all || JBSpaces.spaceOf(t) == space));
    if (all) {
      tabs.sort((a, b) => JBSpaces.list.indexOf(JBSpaces.spaceOf(a)) - JBSpaces.list.indexOf(JBSpaces.spaceOf(b)));
    }
    this.badge.replaceChildren(...(all || !space ? [] : [JBIcons.tile(space)]));
    this.title.textContent = all ? "All spaces" : space?.name || "";
    this.scope.textContent = all ? "This space" : "All spaces";
    this.scope.hidden = JBSpaces.privateWindow || JBSpaces.list.length < 2;
    const nodes = [];
    const pictures = new Map();
    let heading = null;
    this._tileWidth = this._size(all ? 0 : tabs.length);
    this._tiles = [];
    for (const tab of tabs) {
      const own = JBSpaces.spaceOf(tab);
      if (all && own != heading) {
        const head = this.h("div", "jb-gallery-space");
        head.append(JBIcons.tile(own), this.h("span", null, own.name));
        nodes.push(head);
        heading = own;
      }
      const tile = this.h("button", "jb-tile");
      tile.toggleAttribute("selected", tab.selected);
      const icon = this.h("img", "jb-tile-favicon");
      icon.alt = "";
      if (tab.getAttribute("image")) {
        icon.src = tab.getAttribute("image");
      }
      const x = this.h("span", "jb-icon-button jb-close-button");
      x.title = "Close card (Delete)";
      const caption = this.h("div", "jb-tile-caption");
      caption.append(icon, this.h("span", "jb-tile-label", tab.label), x);
      const picture = this.h("div", "jb-tile-picture");
      tile.append(caption, picture);
      const entry = { tab, tile, picture };
      x.addEventListener("click", e => {
        e.stopPropagation();
        this._closeCard(entry);
      });
      tile.addEventListener("click", () => this.close(tab));
      nodes.push(tile);
      this._tiles.push(entry);
      pictures.set(tab, this._paint(tab, picture));
    }
    if (!tabs.length) {
      nodes.push(this.h("div", "jb-gallery-empty", "No cards"));
    }
    this.grid.replaceChildren(...nodes);
    this._applyFilter();
    return pictures;
  },

  /** As large as they can be with every card in sight: few cards, large pictures. */
  _size(count) {
    const gap = 16;
    const width = Math.min(1400, window.innerWidth * 0.94) - 12;
    const height = window.innerHeight - 104;
    let best = { columns: 1, tile: 0 };
    for (let columns = 1; columns <= Math.max(1, count); columns++) {
      const rows = Math.ceil(count / columns);
      const tile = Math.min(600, (width - gap * (columns - 1)) / columns, ((height - gap * (rows - 1)) / rows - 34) * 1.6);
      if (tile > best.tile + 1) {
        best = { columns, tile };
      }
    }
    const fits = count && best.tile >= 250;
    this.grid.style.setProperty("--jb-tiles", fits ? best.columns : "auto-fill");
    this.grid.style.setProperty("--jb-tile", fits ? `${Math.floor(best.tile)}px` : "1fr");
    return fits ? best.tile : 330;
  },

  _applyFilter() {
    const q = this.filter.value.trim().toLowerCase();
    for (const { tab, tile } of this._tiles) {
      const url = tab.linkedBrowser.currentURI?.spec || "";
      tile.hidden = !!q && !tab.label.toLowerCase().includes(q) && !url.toLowerCase().includes(q);
    }
  },

  async _paint(tab, picture) {
    const wg = tab.linkedBrowser.browsingContext?.currentWindowGlobal;
    const asleep = () => {
      const icon = this.h("img");
      icon.alt = "";
      icon.src = tab.getAttribute("image") || "chrome://global/skin/icons/defaultFavicon.svg";
      picture.replaceChildren(icon);
    };
    if (!wg || tab.hasAttribute("pending") || tab.hasAttribute("discarded")) {
      asleep();
      return;
    }
    try {
      const width = tab.linkedBrowser.clientWidth || 1200;
      const height = Math.min(tab.linkedBrowser.clientHeight || 800, (width * 10) / 16);
      const scale = Math.min(1, (this._tileWidth * window.devicePixelRatio) / width);
      const bitmap = await wg.drawSnapshot(new DOMRect(0, 0, width, height), scale, "white");
      const canvas = this.h("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext("bitmaprenderer").transferFromImageBitmap(bitmap);
      picture.replaceChildren(canvas);
    } catch (e) {
      asleep();
    }
  },
};
