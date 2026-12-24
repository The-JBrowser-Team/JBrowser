/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// JBrowser's canvas.
//
// Every card (tab) of the active space sits on a canvas that scrolls sideways: cards side by side in columns, up to
// three on top of each other in a column (a stack). Cards on screen keep their pages active, so they render and
// update live; cards scrolled out of sight go inactive, like background tabs. Using a card selects its tab, so the
// address bar, find bar and everything else follow the card you use.
//
// The canvas is a CSS grid: one track per column (a percentage of the canvas), and 60 thin rows that the cards of a
// stack share. What a card remembers, as tab attributes kept with the session:
//   jb-width   its column's width, in percent of the canvas (else jbrowser.canvas.defaultWidth)
//   jb-stack   the id of its stack: neighbouring cards with the same id share a column
//   jb-height  its share of a stack's height
//
// Motion: a change is laid out once, then the cards glide from where they were to where they are (transform and
// clip-path only), so a page is never re-laid-out during an animation.
//
// Turned on with the pref jbrowser.canvas.enabled.

var JBCanvas = {
  PREF: "jbrowser.canvas.enabled",
  WIDTH_PREF: "jbrowser.canvas.defaultWidth",
  STRIP_PREF: "jbrowser.canvas.minimap",
  KEYS: { "jb-width": "jbWidth", "jb-stack": "jbStack", "jb-height": "jbHeight" }, // attribute: session store name
  MIN_WIDTH: 15,
  MIN_HEIGHT: 20,
  MAX_STACK: 3,
  ROWS: 60,
  GAP: 8,
  SNAPS: [25, 100 / 3, 50, 200 / 3, 75, 100],
  EASE: "cubic-bezier(0.22, 0.9, 0.28, 1)",
  LAYOUT_EVENTS: ["TabOpen", "TabClose", "TabMove", "TabShow", "TabHide", "TabPinned", "TabUnpinned"],
  HTML: "http://www.w3.org/1999/xhtml",

  active: false,
  _onScreen: new Set(), // <browser>s of the cards on screen
  _cards: new Map(), // panel -> its tab, for the panels laid out as cards
  _observer: null,
  _layoutTimer: 0,
  _entering: null, // the direction the next layout's cards come from (a switch of space)

  init() {
    Services.prefs.addObserver(this.PREF, this);
    Services.prefs.addObserver(this.STRIP_PREF, this);
    this.panels.addEventListener("scroll", () => this._updateStripView(), { passive: true });
    new ResizeObserver(() => this._scheduleStrip()).observe(this.panels);
    gBrowser.tabContainer.addEventListener("TabAttrModified", this);
    gBrowser.tabContainer.addEventListener("SSTabRestoring", this);
    window.addEventListener("SSWindowStateReady", this);
    if (Services.prefs.getBoolPref(this.PREF, false)) {
      this.enable();
    }
  },

  uninit() {
    Services.prefs.removeObserver(this.PREF, this);
    Services.prefs.removeObserver(this.STRIP_PREF, this);
    this.disable();
  },

  observe(_subject, topic, data) {
    if (topic != "nsPref:changed") {
      return;
    }
    if (data == this.PREF) {
      Services.prefs.getBoolPref(this.PREF, false) ? this.enable() : this.disable();
    } else if (data == this.STRIP_PREF && this.active) {
      if (Services.prefs.getBoolPref(data, true)) {
        this._buildStrip();
        this._scheduleStrip();
      } else {
        this.strip?.remove();
        this.strip = null;
      }
    }
  },

  get panels() {
    return gBrowser.tabpanels;
  },

  get still() {
    return window.gReduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  },

  /** Called by the tab switcher: should this page keep rendering although its tab isn't selected? */
  keepsActive(browser) {
    return this.active && this._onScreen.has(browser);
  },

  enable() {
    if (this.active) {
      return;
    }
    this.active = true;
    this.panels.setAttribute("jb-canvas", "true");
    document.documentElement.setAttribute("jb-canvas", "true");
    // A little beyond the edges: a card is awake by the time it scrolls in.
    this._observer = new IntersectionObserver(entries => this._onIntersect(entries), {
      root: this.panels,
      rootMargin: "0px 120px",
    });
    for (const type of [...this.LAYOUT_EVENTS, "TabSelect"]) {
      gBrowser.tabContainer.addEventListener(type, this);
    }
    this._buildStrip();
    this._buildSlot();
    this.layout(false);
    this._showSelected(false);
  },

  disable() {
    if (!this.active) {
      return;
    }
    for (const type of [...this.LAYOUT_EVENTS, "TabSelect"]) {
      gBrowser.tabContainer.removeEventListener(type, this);
    }
    for (const panel of [...this._cards.keys()]) {
      this._release(panel);
    }
    for (const panel of this.panels.querySelectorAll(":scope > .jb-parked")) {
      panel.classList.remove("jb-parked");
    }
    this._observer.disconnect();
    this._observer = null;
    this.active = false;
    for (const browser of this._onScreen) {
      if (browser != gBrowser.selectedBrowser) {
        browser.docShellIsActive = false;
      }
    }
    this._onScreen.clear();
    this.panels.removeAttribute("jb-canvas");
    this.panels.style.removeProperty("grid-template-columns");
    document.documentElement.removeAttribute("jb-canvas");
    this.strip?.remove();
    this.strip = null;
    this.slot?.remove();
    this.slot = null;
  },

  handleEvent(event) {
    switch (event.type) {
      case "TabSelect":
        this._showSelected(true);
        this._scheduleStrip();
        break;
      case "TabAttrModified":
        this._updateHeader(event.target);
        break;
      case "SSTabRestoring":
        this._recall(event.target);
        this._scheduleLayout();
        break;
      case "SSWindowStateReady":
        // Last time's cards are back. Most aren't loaded yet, but each has its place already.
        gBrowser.tabs.forEach(tab => this._recall(tab));
        this._scheduleLayout();
        break;
      case "focus":
      case "mousedown": {
        // Using a card selects it (focus covers clicks inside the page, which never reach the chrome).
        const tab = this._cards.get(event.currentTarget.closest(".jb-card"));
        if (tab && !tab.closing && tab != gBrowser.selectedTab) {
          gBrowser.selectedTab = tab;
        }
        break;
      }
      default:
        this._scheduleLayout();
    }
  },

  /** A restored tab's width, stack and height. */
  _recall(tab) {
    for (const [attribute, key] of Object.entries(this.KEYS)) {
      const value = SessionStore.getCustomTabValue(tab, key);
      if (value) {
        tab.setAttribute(attribute, value);
      }
    }
  },

  // ---------------------------------------------------------------- what's on the canvas
  /** The tabs shown as cards, in order: the active space's (spaces.js hides the others). */
  cardTabs() {
    return gBrowser.visibleTabs.filter(tab => !tab.closing);
  },

  /** The cards by column: neighbours of one stack share a column. */
  columns() {
    const columns = [];
    for (const tab of this.cardTabs()) {
      const last = columns.at(-1);
      const stack = tab.getAttribute("jb-stack");
      if (last && stack && last[0].getAttribute("jb-stack") == stack && last.length < this.MAX_STACK) {
        last.push(tab);
      } else {
        columns.push([tab]);
      }
    }
    return columns;
  },

  columnOf(tab) {
    return this.columns().find(column => column.includes(tab)) || [tab];
  },

  widthOf(tab) {
    const width = parseFloat(tab.getAttribute("jb-width"));
    return width > 0 ? width : Services.prefs.getIntPref(this.WIDTH_PREF, 50);
  },

  /** Remember ``value`` for a card (null: forget it), with the session. */
  _set(tab, attribute, value) {
    if (value === null) {
      tab.removeAttribute(attribute);
      SessionStore.deleteCustomTabValue(tab, this.KEYS[attribute]);
    } else {
      tab.setAttribute(attribute, String(value));
      SessionStore.setCustomTabValue(tab, this.KEYS[attribute], String(value));
    }
  },

  /** Set the width of a card's column (percent of the canvas). */
  setWidth(tab, width) {
    if (!tab || tab.closing) {
      return;
    }
    width = Math.max(this.MIN_WIDTH, Math.min(100, Math.round(width * 100) / 100));
    for (const card of this.columnOf(tab)) {
      this._set(card, "jb-width", width);
      card.removeAttribute("jb-width-before");
    }
    this.layout();
    if (tab.selected) {
      this._showSelected(true);
    }
  },

  /** Full width, and back to where it was. */
  toggleFull(tab = gBrowser.selectedTab) {
    const current = this.widthOf(tab);
    const before = parseFloat(tab.getAttribute("jb-width-before")) || Services.prefs.getIntPref(this.WIDTH_PREF, 50);
    if (current >= 99) {
      this.setWidth(tab, before < 99 ? before : 50);
    } else {
      this.setWidth(tab, 100);
      tab.setAttribute("jb-width-before", String(current));
    }
  },

  /** Share the canvas evenly between the space's columns (as many as stay comfortable on screen). */
  fit() {
    const columns = this.columns();
    const onScreen = Math.max(1, Math.min(columns.length, Math.floor(this.panels.clientWidth / 320), 5));
    for (const card of columns.flat()) {
      this._set(card, "jb-width", Math.round(10000 / onScreen) / 100);
    }
    this.layout();
    this._showSelected(true);
  },

  // ---------------------------------------------------------------- stacks and order
  /** Take a card out of its stack: a column of its own again. */
  leaveStack(tab) {
    const column = this.columnOf(tab);
    this._set(tab, "jb-stack", null);
    this._set(tab, "jb-height", null);
    const rest = column.filter(card => card != tab);
    for (const card of rest) {
      this._set(card, "jb-height", null);
    }
    if (rest.length == 1) {
      this._set(rest[0], "jb-stack", null);
    }
    return column;
  },

  /** Put ``tab`` above or below ``other``, in its column. */
  stack(tab, other, where = "below") {
    const column = this.columnOf(other).filter(card => card != tab);
    if (tab == other || column.length >= this.MAX_STACK) {
      return false;
    }
    if (!column.includes(tab)) {
      this.leaveStack(tab);
    }
    const id = other.getAttribute("jb-stack") || Math.random().toString(36).slice(2, 10);
    const width = this.widthOf(other);
    for (const card of [...column, tab]) {
      this._set(card, "jb-stack", id);
      this._set(card, "jb-height", null);
      this._set(card, "jb-width", width);
    }
    where == "above" ? gBrowser.moveTabBefore(tab, other) : gBrowser.moveTabAfter(tab, other);
    this.layout();
    return true;
  },

  /** Alt+Shift+S: under the card to its left (the first card: under its right neighbour), or out of its stack. */
  toggleStack(tab = gBrowser.selectedTab) {
    const columns = this.columns();
    const at = columns.findIndex(column => column.includes(tab));
    if (at < 0) {
      return;
    }
    if (columns[at].length > 1) {
      const last = columns[at].filter(card => card != tab).at(-1);
      this.leaveStack(tab);
      gBrowser.moveTabAfter(tab, last);
      this.layout();
      this._showSelected(true);
      return;
    }
    const neighbour = columns[at - 1] || columns[at + 1];
    if (neighbour && !this.stack(tab, neighbour.at(-1))) {
      JBToast.show(`A stack holds ${this.MAX_STACK} cards`);
    }
  },

  /** Ctrl+Alt+arrows: the card next to this one becomes the selected card. */
  focus(direction) {
    const columns = this.columns();
    const at = columns.findIndex(column => column.includes(gBrowser.selectedTab));
    if (at < 0) {
      return;
    }
    const row = columns[at].indexOf(gBrowser.selectedTab);
    const target = {
      left: () => columns[at - 1]?.[Math.min(row, columns[at - 1].length - 1)],
      right: () => columns[at + 1]?.[Math.min(row, columns[at + 1].length - 1)],
      up: () => columns[at][row - 1],
      down: () => columns[at][row + 1],
    }[direction]();
    if (target) {
      gBrowser.selectedTab = target;
    }
  },

  /** Ctrl+Alt+Shift+arrows: move the card one place. */
  move(direction, tab = gBrowser.selectedTab) {
    const columns = this.columns();
    const at = columns.findIndex(column => column.includes(tab));
    const column = columns[at];
    if (!column) {
      return;
    }
    const row = column.indexOf(tab);
    if (direction == "up" || direction == "down") {
      const other = column[row + (direction == "up" ? -1 : 1)];
      if (other) {
        direction == "up" ? gBrowser.moveTabBefore(tab, other) : gBrowser.moveTabAfter(tab, other);
        this.layout();
      }
      return;
    }
    if (column.length > 1) {
      // Out of the stack, to the side.
      const rest = column.filter(card => card != tab);
      this.leaveStack(tab);
      direction == "left" ? gBrowser.moveTabBefore(tab, rest[0]) : gBrowser.moveTabAfter(tab, rest.at(-1));
    } else {
      const next = columns[at + (direction == "left" ? -1 : 1)];
      if (!next) {
        return;
      }
      direction == "left" ? gBrowser.moveTabBefore(tab, next[0]) : gBrowser.moveTabAfter(tab, next.at(-1));
    }
    this.layout();
    this._showSelected(true);
  },

  // ---------------------------------------------------------------- layout
  _scheduleLayout() {
    // Tab events fire before the tabbrowser has finished (TabClose comes before the tab is gone): lay out after.
    if (!this._layoutTimer) {
      this._layoutTimer = setTimeout(() => {
        this._layoutTimer = 0;
        this.layout();
      }, 0);
    }
  },

  /** A column's track: its share of the canvas, less its share of the gaps. */
  _track(width) {
    return `calc(${width}% - ${(this.GAP * (100 - width)) / 100}px)`;
  },

  layout(animate = true) {
    if (!this.active) {
      return;
    }
    const entering = this._entering;
    this._entering = null;
    const glide = animate && !this.still && !entering && !document.hidden;
    const before = new Map();
    if (glide) {
      for (const panel of this._cards.keys()) {
        before.set(panel, panel.getBoundingClientRect());
      }
    }
    // Cards that have left the canvas (closed, or in another space) go first, keeping the size they had.
    const staying = new Set(this.cardTabs());
    const leaving = [...this._cards].filter(([panel, tab]) => !staying.has(tab) || !panel.isConnected)
      .map(([panel]) => [panel, panel.offsetWidth, panel.offsetHeight]);
    for (const [panel, width, height] of leaving) {
      this._release(panel, width, height);
    }
    const columns = this.columns();
    const fresh = [];
    let selectedIsNew = false;
    let total = 0;
    const tracks = columns.map((column, c) => {
      const width = this.widthOf(column[0]);
      total += width;
      const lines = this._rowLines(column);
      column.forEach((tab, r) => {
        gBrowser._insertBrowser(tab); // a lazy (restored) tab gets its page now
        const panel = document.getElementById(tab.linkedPanel);
        if (!panel) {
          return;
        }
        panel.style.gridColumn = String(c + 1);
        panel.style.gridRow = `${lines[r]} / ${lines[r + 1]}`;
        panel.toggleAttribute("jb-stacked", r < column.length - 1);
        tab.toggleAttribute("jb-in-stack", column.length > 1);
        if (!this._cards.has(panel)) {
          panel.classList.add("jb-card");
          panel.classList.remove("jb-parked");
          panel.addEventListener("mousedown", this, true);
          panel.querySelector("browser")?.addEventListener("focus", this);
          this._addChrome(panel);
          this._observer.observe(panel);
          selectedIsNew ||= tab.selected;
          fresh.push(panel);
        }
        this._cards.set(panel, tab);
        this._updateHeader(tab);
      });
      return `max(180px, ${this._track(width)})`;
    });
    this.panels.style.gridTemplateColumns = tracks.join(" ");
    this._placeSlot(total, columns.length);
    if (selectedIsNew) {
      // A new card was selected before it was laid out (TabSelect comes first): bring it into view now.
      this._showSelected(!entering);
    }
    if (entering) {
      this._enter(entering);
    } else if (glide && before.size) {
      this._glide(before, fresh);
    }
    this._scheduleStrip();
  },

  /** The grid lines between a stack's cards (1 ... 61). */
  _rowLines(column) {
    if (column.length == 1) {
      return [1, -1];
    }
    const shares = column.map(tab => parseFloat(tab.getAttribute("jb-height")) || 100 / column.length);
    const sum = shares.reduce((a, b) => a + b, 0);
    const lines = [1];
    let at = 0;
    for (const share of shares) {
      at += share;
      lines.push(1 + Math.round((at / sum) * this.ROWS));
    }
    return lines;
  },

  // ---------------------------------------------------------------- motion
  /** The cards glide from their old places (``before``) to their new ones; new cards rise into place. */
  _glide(before, fresh) {
    const out = "-40px";
    const view = this.panels.getBoundingClientRect();
    for (const panel of this._cards.keys()) {
      const to = panel.getBoundingClientRect();
      if (to.right < view.left - 400 || to.left > view.right + 400) {
        continue;
      }
      const from = before.get(panel);
      panel._jbMotion?.cancel();
      panel._jbMotion = null;
      if (!from) {
        if (fresh.includes(panel)) {
          panel._jbMotion = panel.animate(
            [{ opacity: 0, transform: "translateY(10px) scale(0.965)" }, { opacity: 1, transform: "none" }],
            { duration: 240, easing: this.EASE });
        }
        continue;
      }
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      const dw = to.width - from.width;
      const dh = to.height - from.height;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(dw) < 1 && Math.abs(dh) < 1) {
        continue;
      }
      const open = `inset(${out} ${out} ${out} ${out} round 10px)`;
      const right = dw > 1 ? `${dw}px` : out;
      const bottom = dh > 1 ? `${dh}px` : out;
      panel._jbMotion = panel.animate(
        [{ transform: `translate(${dx}px, ${dy}px)`, clipPath: `inset(${out} ${right} ${bottom} ${out} round 10px)` },
         { transform: "none", clipPath: open }],
        { duration: 260, easing: this.EASE });
    }
  },

  /** A space's cards come in from the side you're going to, one after another. */
  _enter(direction) {
    if (this.still) {
      return;
    }
    const view = this.panels.getBoundingClientRect();
    const sign = direction == "back" ? -1 : 1;
    const visible = [...this._cards.keys()]
      .map(panel => [panel, panel.getBoundingClientRect()])
      .filter(([, r]) => r.right > view.left && r.left < view.right)
      .sort((a, b) => sign * (a[1].left - b[1].left) || a[1].top - b[1].top);
    visible.forEach(([panel], i) => {
      panel._jbMotion?.cancel();
      panel._jbMotion = panel.animate(
        [{ opacity: 0, transform: `translateX(${sign * 56}px) scale(0.985)` }, { opacity: 1, transform: "none" }],
        { duration: 300, delay: i * 35, easing: this.EASE, fill: "backwards" });
    });
  },

  // ---------------------------------------------------------------- the empty place
  // When the cards leave part of the canvas free, the free part is a place for the next card: click it.
  _buildSlot() {
    this.slot = this._h("button", "jb-slot");
    this.slot.title = "New card (Ctrl+T)";
    this.slot.setAttribute("aria-label", "New card");
    this.slot.hidden = true;
    this.slot.addEventListener("click", () => JBSpaces.openNewCard());
    this.slot.append(this._h("span", "jb-slot-plus"));
    this.panels.after(this.slot);
  },

  _placeSlot(total, columns) {
    if (!this.slot) {
      return;
    }
    const free = 100 - total;
    this.slot.hidden = free < 12 || !columns || JBSpaces.active == null;
    if (!this.slot.hidden) {
      // The same sum as the tracks: where the last column ends, plus a gap.
      this.slot.style.insetInlineStart = `calc(${total}% + ${(this.GAP * total) / 100}px)`;
    }
  },

  // ---------------------------------------------------------------- the overview strip
  // Under the canvas, when the cards don't all fit: a little map of the space's cards (the selected one marked)
  // with the part on screen outlined. Click or drag it to move along the canvas. Pref jbrowser.canvas.minimap.
  _buildStrip() {
    if (this.strip || !Services.prefs.getBoolPref(this.STRIP_PREF, true)) {
      return;
    }
    const strip = this._h("div", "jb-strip");
    strip.id = "jb-strip";
    strip.hidden = true;
    strip.setAttribute("role", "scrollbar");
    strip.setAttribute("aria-orientation", "horizontal");
    strip.setAttribute("aria-label", "Cards of this space");
    this.stripCards = this._h("div", "jb-strip-cards");
    this.stripView = this._h("div", "jb-strip-view");
    strip.append(this.stripCards, this.stripView);
    const scrollTo = (e, smooth) => {
      const r = strip.getBoundingClientRect();
      const p = this.panels;
      p.scrollTo({ left: ((e.clientX - r.left) / r.width) * p.scrollWidth - p.clientWidth / 2,
                   behavior: smooth && !this.still ? "smooth" : "instant" });
    };
    strip.addEventListener("pointerdown", e => {
      strip.setPointerCapture(e.pointerId);
      scrollTo(e, true);
      const move = ev => scrollTo(ev, false);
      const up = () => {
        strip.removeEventListener("pointermove", move);
        strip.removeEventListener("pointerup", up);
        strip.removeEventListener("pointercancel", up);
      };
      strip.addEventListener("pointermove", move);
      strip.addEventListener("pointerup", up);
      strip.addEventListener("pointercancel", up);
    });
    this.panels.after(strip);
    this.strip = strip;
  },

  _scheduleStrip() {
    if (this.strip && !this._stripFrame) {
      this._stripFrame = requestAnimationFrame(() => {
        this._stripFrame = 0;
        this._updateStrip();
      });
    }
  },

  /** Redraw the map (after a layout, a resize or another card is selected; scrolling only moves the outline). */
  _updateStrip() {
    if (!this.strip || !this.active) {
      return;
    }
    const p = this.panels;
    // Where the cards end once they're still (scrollWidth would count cards that are just gliding).
    const end = Math.max(0, ...[...this._cards.keys()].map(panel => panel.offsetLeft - p.offsetLeft + panel.offsetWidth));
    const total = Math.max(end, p.clientWidth);
    this.strip.hidden = total <= p.clientWidth + 2;
    if (this.strip.hidden) {
      return;
    }
    const percent = x => `${(x / total) * 100}%`;
    const blocks = [];
    const height = p.clientHeight || 1;
    for (const [panel, tab] of this._cards) {
      const block = this._h("div", "jb-strip-card");
      block.style.left = percent(panel.offsetLeft - p.offsetLeft);
      block.style.width = percent(panel.offsetWidth);
      block.style.top = `${(100 * (panel.offsetTop - p.offsetTop)) / height}%`;
      block.style.height = `${(100 * panel.offsetHeight) / height}%`;
      block.toggleAttribute("selected", tab.selected);     // (Firefox marks the panel a moment later)
      blocks.push(block);
    }
    this.stripCards.replaceChildren(...blocks);
    this._updateStripView();
  },

  _updateStripView() {
    if (!this.strip || this.strip.hidden) {
      return;
    }
    const p = this.panels;
    this.stripView.style.left = `${(p.scrollLeft / p.scrollWidth) * 100}%`;
    this.stripView.style.width = `${(p.clientWidth / p.scrollWidth) * 100}%`;
  },

  // ---------------------------------------------------------------- a card's header and handles
  _h(tag, cls) {
    const el = document.createElementNS(this.HTML, tag);
    if (cls) {
      el.className = cls;
    }
    return el;
  },

  _addChrome(panel) {
    const container = panel.querySelector(".browserContainer");
    if (!container || container.querySelector(".jb-card-header")) {
      return;
    }
    const tabOf = () => this._cards.get(panel);
    const button = (cls, title, run) => {
      const b = this._h("button", `jb-card-button ${cls}`);
      b.title = title;
      b.tabIndex = -1;
      b.addEventListener("click", run);
      return b;
    };
    const header = this._h("div", "jb-card-header");
    const icon = this._h("img", "jb-card-icon");
    icon.alt = "";
    header.append(icon, this._h("span", "jb-card-title"),
      button("jb-card-sound", "Mute", () => tabOf()?.toggleMuteAudio()),
      button("jb-card-width", "Width", e => this._openWidthMenu(e, panel)),
      button("jb-card-close", "Close (Ctrl+W)", () => this.close(tabOf())),
      this._h("span", "jb-card-progress"));
    header.addEventListener("dblclick", e => {
      if (!e.target.closest(".jb-card-button") && tabOf()) {
        this.toggleFull(tabOf());
      }
    });
    header.addEventListener("auxclick", e => {
      if (e.button == 1) {
        this.close(tabOf());
      }
    });
    header.addEventListener("contextmenu", e => {
      e.preventDefault();
      document.getElementById("tabContextMenu")?.openPopupAtScreen(e.screenX, e.screenY, true, e);
    });
    header.addEventListener("pointerdown", e => this._startDrag(e, panel, header));
    container.prepend(header);

    const handle = this._h("div", "jb-resize");
    handle.addEventListener("pointerdown", e => this._startResize(e, panel, handle));
    handle.addEventListener("dblclick", () => {
      if (tabOf()) {
        this.setWidth(tabOf(), Services.prefs.getIntPref(this.WIDTH_PREF, 50));
      }
    });
    const divider = this._h("div", "jb-resize-stack");
    divider.addEventListener("pointerdown", e => this._startStackResize(e, panel, divider));
    divider.addEventListener("dblclick", () => {
      for (const card of this.columnOf(tabOf())) {
        this._set(card, "jb-height", null);
      }
      this.layout();
    });
    panel.append(handle, divider);
  },

  /** Close a card, with a way back. */
  close(tab) {
    if (!tab || tab.closing) {
      return;
    }
    const empty = isBlankPageURL(tab.linkedBrowser.currentURI?.spec || "about:blank");
    gBrowser.removeTab(tab, { animate: true });
    if (!empty && tab.closing && !JBSpaces.privateWindow) {
      JBToast.show("Card closed", { label: "Undo", run: () => SessionWindowUI.undoCloseTab(window) });
    }
  },

  _updateHeader(tab) {
    const panel = tab.linkedPanel && document.getElementById(tab.linkedPanel);
    const header = panel?.querySelector(".jb-card-header");
    if (!header) {
      return;
    }
    const image = tab.getAttribute("image");
    const [icon, title, sound, width] = header.children;
    if (image) {
      if (icon.getAttribute("src") != image) {
        icon.src = image;
      }
      icon.removeAttribute("noicon");
    } else {
      icon.removeAttribute("src");
      icon.setAttribute("noicon", "true");
    }
    header.toggleAttribute("busy", tab.hasAttribute("busy"));
    header.toggleAttribute("pending", tab.hasAttribute("pending") || tab.hasAttribute("discarded"));
    if (title.textContent != tab.label) {
      title.textContent = tab.label;
      title.title = tab.label;
    }
    const muted = tab.hasAttribute("muted");
    sound.hidden = !muted && !tab.hasAttribute("soundplaying");
    sound.toggleAttribute("muted", muted);
    sound.title = muted ? "Unmute" : "Mute";
    width.textContent = `${Math.round(this.widthOf(tab))}%`;
  },

  // ---------------------------------------------------------------- resizing
  /** Follow the pointer until it's let go. ``move(e)`` is called at most once per frame. */
  _followPointer(event, el, attribute, move, end) {
    event.preventDefault();
    el.setPointerCapture(event.pointerId);
    document.documentElement.setAttribute(attribute, "true");
    let latest = null;
    let frame = 0;
    const onMove = e => {
      latest = e;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        move(latest);
      });
    };
    const onEnd = e => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onEnd);
      el.removeEventListener("pointercancel", onEnd);
      cancelAnimationFrame(frame);
      document.documentElement.removeAttribute(attribute);
      if (latest && e.type == "pointerup") {
        move(latest);
      }
      end(e);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onEnd);
    el.addEventListener("pointercancel", onEnd);
  },

  _startResize(event, panel, handle) {
    const tab = this._cards.get(panel);
    if (event.button != 0 || !tab) {
      return;
    }
    const columns = this.columns();
    const at = columns.findIndex(column => column.includes(tab));
    const tracks = columns.map(column => this.widthOf(column[0]));
    const others = tracks.reduce((a, b) => a + b, 0) - tracks[at];
    const canvas = this.panels.clientWidth;
    const startX = event.clientX;
    const startPx = panel.getBoundingClientRect().width;
    const labels = columns[at].map(card => document.getElementById(card.linkedPanel)?.querySelector(".jb-card-width"));
    let width = tracks[at];
    this._followPointer(event, handle, "jb-resizing", e => {
      width = ((startPx + e.clientX - startX + this.GAP) / (canvas + this.GAP)) * 100;
      // Settle on round shares, and on exactly filling the canvas.
      const snaps = others < 100 - this.MIN_WIDTH ? [...this.SNAPS, 100 - others] : this.SNAPS;
      const snap = e.shiftKey ? undefined : snaps.find(s => Math.abs(s - width) < 1.4);
      width = Math.max(this.MIN_WIDTH, Math.min(100, snap ?? width));
      tracks[at] = width;
      this.panels.style.gridTemplateColumns = tracks.map(w => `max(180px, ${this._track(w)})`).join(" ");
      this._placeSlot(others + width, columns.length);
      for (const label of labels) {
        label.textContent = `${Math.round(width)}%`;
      }
      this._scheduleStrip();
    }, () => {
      for (const card of columns[at]) {
        this._set(card, "jb-width", Math.round(width * 100) / 100);
      }
      this.layout(false);
    });
  },

  _startStackResize(event, panel, divider) {
    const tab = this._cards.get(panel);
    const column = tab ? this.columnOf(tab) : [];
    const at = column.indexOf(tab);
    if (event.button != 0 || at < 0 || at == column.length - 1) {
      return;
    }
    const total = this.panels.clientHeight;
    const shares = column.map(card => (100 * document.getElementById(card.linkedPanel).offsetHeight) / total);
    const pair = shares[at] + shares[at + 1];
    const start = shares[at];
    const startY = event.clientY;
    this._followPointer(event, divider, "jb-resizing-stack", e => {
      let share = start + (100 * (e.clientY - startY)) / total;
      if (!e.shiftKey && Math.abs(share - pair / 2) < 1.6) {
        share = pair / 2;
      }
      shares[at] = Math.max(this.MIN_HEIGHT, Math.min(pair - this.MIN_HEIGHT, share));
      shares[at + 1] = pair - shares[at];
      column.forEach((card, i) => card.setAttribute("jb-height", String(shares[i])));
      const lines = this._rowLines(column);
      column.forEach((card, i) => {
        document.getElementById(card.linkedPanel).style.gridRow = `${lines[i]} / ${lines[i + 1]}`;
      });
    }, () => {
      column.forEach((card, i) => this._set(card, "jb-height", Math.round(shares[i] * 100) / 100));
      this.layout(false);
    });
  },

  _openWidthMenu(event, panel) {
    let menu = document.getElementById("jb-width-menu");
    const item = (label, accel, run) => {
      const mi = document.createXULElement("menuitem");
      mi.setAttribute("label", label);
      if (accel) {
        mi.setAttribute("acceltext", accel);
      }
      mi.addEventListener("command", run);
      menu.appendChild(mi);
      return mi;
    };
    if (!menu) {
      menu = document.createXULElement("menupopup");
      menu.id = "jb-width-menu";
      for (const [width, key] of [[20, "2"], [40, "4"], [50, "5"], [60, "6"], [80, "8"], [100, "0"]]) {
        const mi = item(width == 100 ? "Full width" : `${width}%`, `Alt+${key}`, () => this.setWidth(this._menuTab, width));
        mi.setAttribute("type", "radio");
        mi.dataset.width = width;
      }
      menu.appendChild(document.createXULElement("menuseparator"));
      item("Fit all cards", "Alt+Shift+F", () => this.fit());
      this._stackItem = item("Stack", "Alt+Shift+S", () => this.toggleStack(this._menuTab));
      document.getElementById("mainPopupSet").appendChild(menu);
    }
    this._menuTab = this._cards.get(panel);
    const current = Math.round(this.widthOf(this._menuTab));
    for (const mi of menu.querySelectorAll("[data-width]")) {
      mi.setAttribute("checked", mi.dataset.width == current ? "true" : "false");
    }
    const stacked = this.columnOf(this._menuTab).length > 1;
    this._stackItem.setAttribute("label", stacked ? "Take out of the stack" : "Stack with its neighbour");
    this._stackItem.disabled = !stacked && this.columns().length < 2;
    menu.openPopup(event.currentTarget, "after_end", 0, 4, false, false, event);
  },

  // ---------------------------------------------------------------- moving a card by its header
  // Hold a card's header and drag: a small slab with the card's name follows the pointer, and a mark shows where the
  // card would go: between two columns, or above or below a card (a stack). Drop it on a space's icon in the sidebar
  // to move it there. Esc puts it back.
  _startDrag(event, panel, header) {
    const tab = this._cards.get(panel);
    if (event.button != 0 || !tab || event.target.closest(".jb-card-button")) {
      return;
    }
    const startX = event.clientX;
    const startY = event.clientY;
    let drag = null;
    header.setPointerCapture(event.pointerId); // from the start: a quick flick leaves the header at once
    const move = e => {
      if (!drag) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 7) {
          return;
        }
        drag = this._liftCard(tab, panel);
      }
      drag.x = e.clientX;
      drag.y = e.clientY;
      this._dragTo(drag);
    };
    const finish = drop => {
      header.removeEventListener("pointermove", move);
      header.removeEventListener("pointerup", up);
      header.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      if (drag) {
        this._dropCard(drag, drop);
      }
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = e => {
      if (e.key == "Escape" && drag) {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }
    };
    header.addEventListener("pointermove", move);
    header.addEventListener("pointerup", up);
    header.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  },

  _liftCard(tab, panel) {
    const ghost = this._h("div", "jb-drag-ghost");
    const icon = this._h("img");
    icon.alt = "";
    if (tab.getAttribute("image")) {
      icon.src = tab.getAttribute("image");
    }
    const label = this._h("span");
    label.textContent = tab.label;
    ghost.append(icon, label);
    const mark = this._h("div", "jb-drop-mark");
    mark.hidden = true;
    document.documentElement.append(mark, ghost);
    document.documentElement.setAttribute("jb-dragging-card", "true");
    panel.setAttribute("jb-lifted", "true");
    const drag = { tab, panel, ghost, mark, target: null, columns: this.columns() };
    // Near the canvas's edges, the canvas moves along.
    drag.timer = setInterval(() => {
      const r = this.panels.getBoundingClientRect();
      const edge = 56;
      const pull = drag.x < r.left + edge ? drag.x - r.left - edge : drag.x > r.right - edge ? drag.x - r.right + edge : 0;
      if (pull && drag.y > r.top && drag.y < r.bottom && this.panels.scrollWidth > this.panels.clientWidth) {
        this.panels.scrollLeft += Math.max(-edge, Math.min(edge, pull)) / 3;
        this._dragTo(drag);
      }
    }, 16);
    return drag;
  },

  _dragTo(drag) {
    drag.ghost.style.transform = `translate(${drag.x + 12}px, ${drag.y + 10}px)`;
    const target = this._dropTarget(drag);
    if (drag.space != target?.button) {
      drag.space?.removeAttribute("drop");
      drag.space = target?.button;
      drag.space?.setAttribute("drop", "true");
    }
    drag.target = target;
    drag.mark.hidden = !target?.rect;
    if (target?.rect) {
      const { left, top, width, height } = target.rect;
      drag.mark.toggleAttribute("stack", target.kind == "stack");
      drag.mark.style.cssText = `transform: translate(${left}px, ${top}px); width: ${width}px; height: ${height}px`;
    }
  },

  _dropTarget({ tab, x, y, columns }) {
    const r = this.panels.getBoundingClientRect();
    if (x < r.left - 20 || x > r.right + 20 || y < r.top - 60 || y > r.bottom + 40) {
      const button = document.elementsFromPoint(x, y).find(el => el.matches?.(".jb-space-button:not(.jb-space-add)"));
      return button ? { kind: "space", button } : null;
    }
    const rects = columns.map(column => {
      const cards = column.map(card => document.getElementById(card.linkedPanel).getBoundingClientRect());
      return { left: cards[0].left, right: cards[0].right, cards };
    });
    const own = columns.findIndex(column => column.includes(tab));
    const alone = columns[own].length == 1;
    let at = rects.findIndex(c => x < c.right + this.GAP / 2);
    if (at < 0) {
      at = rects.length - 1;
    }
    const c = rects[at];
    const width = c.right - c.left;
    const inside = (x - c.left) / width;
    const between = (index, edge) => {
      // Between columns; where the card already is, there's nothing to do.
      if (alone && (index == own || index == own + 1)) {
        return null;
      }
      return { kind: "between", index,
               rect: { left: Math.max(r.left, Math.min(r.right - 4, edge - 2)), top: r.top, width: 4, height: r.height } };
    };
    if (inside < 0.24) {
      return between(at, c.left - this.GAP / 2);
    }
    if (inside > 0.76) {
      return between(at + 1, c.right + this.GAP / 2);
    }
    const row = Math.max(0, c.cards.findIndex(card => y < card.bottom));
    const other = columns[at][row];
    if (other == tab || (at != own && columns[at].length >= this.MAX_STACK)) {
      return null;
    }
    const card = c.cards[row];
    const above = y < card.top + card.height / 2;
    return { kind: "stack", other, where: above ? "above" : "below",
             rect: { left: card.left, top: above ? card.top : card.top + card.height / 2, width, height: card.height / 2 } };
  },

  _dropCard(drag, drop) {
    clearInterval(drag.timer);
    const { tab, panel, ghost, mark, target, columns } = drag;
    drag.space?.removeAttribute("drop");
    mark.remove();
    document.documentElement.removeAttribute("jb-dragging-card");
    panel.removeAttribute("jb-lifted");
    ghost.classList.add("dropped");
    setTimeout(() => ghost.remove(), 160);
    if (!drop || !target || tab.closing) {
      return;
    }
    if (target.kind == "space") {
      const space = JBSpaces.byId(target.button.dataset.space);
      if (space) {
        JBSpaces.moveCard(tab, space);
      }
    } else if (target.kind == "stack") {
      this.stack(tab, target.other, target.where);
    } else {
      const before = columns[target.index]?.find(card => card != tab);
      const after = columns[target.index - 1]?.findLast(card => card != tab);
      this.leaveStack(tab);
      if (before) {
        gBrowser.moveTabBefore(tab, before);
      } else if (after) {
        gBrowser.moveTabAfter(tab, after);
      }
      this.layout();
    }
    gBrowser.selectedTab = tab;
    this._showSelected(true);
  },

  // ---------------------------------------------------------------- leaving the canvas, waking and sleeping
  _release(panel, width = 0, height = 0) {
    this._observer?.unobserve(panel);
    panel.removeEventListener("mousedown", this, true);
    panel._jbMotion?.cancel();
    panel._jbMotion = null;
    const browser = panel.querySelector("browser");
    if (browser) {
      browser.removeEventListener("focus", this);
      this._setOnScreen(browser, false);
    }
    for (const part of panel.querySelectorAll(".jb-card-header, .jb-resize, .jb-resize-stack")) {
      part.remove();
    }
    panel.classList.remove("jb-card");
    panel.removeAttribute("jb-stacked");
    panel.style.removeProperty("grid-column");
    panel.style.removeProperty("grid-row");
    if (width && height) {
      // Its page keeps this size while it's away, so nothing is laid out again when its space comes back.
      panel.classList.add("jb-parked");
      panel.style.setProperty("--jb-parked-width", `${width}px`);
      panel.style.setProperty("--jb-parked-height", `${height}px`);
    }
    this._cards.get(panel)?.removeAttribute("jb-in-stack");
    this._cards.delete(panel);
  },

  _onIntersect(entries) {
    for (const entry of entries) {
      const browser = entry.target.querySelector("browser");
      if (browser) {
        this._setOnScreen(browser, entry.isIntersecting);
        const tab = this._cards.get(entry.target);
        if (entry.isIntersecting && tab?.hasAttribute("pending")) {
          SessionStore.maybeRestoreTabContent?.(tab); // a card from last time, now in sight: load it
        }
      }
    }
  },

  _setOnScreen(browser, onScreen) {
    if (onScreen) {
      this._onScreen.add(browser);
      browser.docShellIsActive = true; // render it, like a split-view page
    } else {
      this._onScreen.delete(browser);
      if (browser != gBrowser.selectedBrowser) {
        browser.docShellIsActive = false; // out of sight: stop rendering, like a background tab
      }
    }
  },

  _showSelected(smooth) {
    const panel = document.getElementById(gBrowser.selectedTab.linkedPanel);
    if (panel && this._cards.has(panel)) {
      panel.scrollIntoView({ block: "nearest", inline: "nearest",
                             behavior: smooth && !this.still ? "smooth" : "instant" });
    }
  },
};

window.addEventListener("load", () => setTimeout(() => JBCanvas.init(), 0), { once: true });
window.addEventListener("unload", () => JBCanvas.uninit(), { once: true });
