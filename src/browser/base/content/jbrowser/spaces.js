/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// Spaces: Home, Work, Other and your own. Each space keeps its own cookies, logins and site data, because each is
// a Firefox container (Home uses the default one). A window shows one space at a time: the sidebar and the canvas
// show that space's cards, and the cards of the other spaces are hidden (not closed). Favourites (pinned cards)
// show in every space.
//
// A card belongs to the space of its container, so links opened from a card stay in its space. A new card opens
// in the active space. Selecting a card of another space (from the Lazy Toolbar, say) switches to that space.
//
// The list of spaces is the pref jbrowser.spaces (JSON, shared by all windows):
//   [{ id, name, icon (a symbol of icons.js), color (#rrggbb), userContextId, proxy }]
// proxy is JBrowser 2's per-space proxy ({ mode: inherit | direct | system | manual, type, host, port, username });
// JBrowserGlobal.sys.mjs routes the space's requests through it.
// Incognito: Firefox keeps private browsing per window, so an incognito space is a private window (all black).
//
// New cards: "New card" (Ctrl+T, the + buttons, the menu) opens the Lazy Toolbar, as in JBrowser 2; the card is made
// when you choose where to go. jbrowser.newCard.lazy = false opens a new card page straight away instead.

var JBSpaces = {
  PREF: "jbrowser.spaces",
  DEFAULTS: [
    { id: "home", name: "Home", icon: "home", color: "#3d6df2" },
    { id: "work", name: "Work", icon: "work", color: "#d9692f" },
    { id: "other", name: "Other", icon: "star", color: "#2b9467" },
  ],
  COLORS: ["#3d6df2", "#2d93c9", "#1f9a91", "#2b9467", "#6f9a2e", "#c99316", "#d9692f", "#cf4740", "#c94d82", "#8560c7",
           "#6d7685"],
  list: [],
  active: null,
  _last: new Map(), // space id -> WeakRef of the card last used in it
  _listeners: new Set(),

  get CIS() {
    return ChromeUtils.importESModule("resource://gre/modules/ContextualIdentityService.sys.mjs")
      .ContextualIdentityService;
  },

  get privateWindow() {
    return PrivateBrowsingUtils.isWindowPrivate(window);
  },

  init() {
    if (this.privateWindow) {
      // A private window is JBrowser's incognito space: one space, always black.
      this.list = [{ id: "incognito", name: "Incognito", icon: "incognito", color: "#6c6f7f", userContextId: 0,
                     incognito: true }];
      this.active = this.list[0];
      JBLook.setSpace(this.active.color, true);
      return;
    }
    this._load();
    Services.prefs.addObserver(this.PREF, this);
    for (const type of ["TabOpen", "TabSelect", "TabClose", "TabPinned", "TabUnpinned"]) {
      gBrowser.tabContainer.addEventListener(type, this);
    }
    window.addEventListener("SSWindowRestored", this);
    this._wrapNewTab();
    this.active = this.spaceOf(gBrowser.selectedTab) || this.list[0];
    this.apply();
  },

  uninit() {
    if (!this.privateWindow) {
      Services.prefs.removeObserver(this.PREF, this);
    }
  },

  /** Read the spaces, creating the defaults (and their containers) the first time. */
  _load() {
    let list = [];
    try {
      list = JSON.parse(Services.prefs.getStringPref(this.PREF, "[]"));
    } catch (e) {}
    if (!Array.isArray(list) || !list.length) {
      list = this.DEFAULTS.map(s => ({ ...s }));
      // A fresh profile: Firefox's own example containers (Personal, Work, Banking, Shopping) would only confuse;
      // JBrowser's spaces are the containers.
      if (!Services.prefs.getBoolPref("jbrowser.spaces.containersReset", false)) {
        for (const identity of this.CIS.getPublicIdentities()) {
          this.CIS.remove(identity.userContextId);
        }
        Services.prefs.setBoolPref("jbrowser.spaces.containersReset", true);
      }
    }
    let changed = false;
    for (const space of list) {
      if (space.id == "home") {
        space.userContextId = 0;
      } else if (!space.userContextId || !this.CIS.getPublicIdentityFromId(space.userContextId)) {
        const identity = this.CIS.create(space.name, "circle", this._containerColor(space.color));
        space.userContextId = identity.userContextId;
        changed = true;
      }
    }
    for (const space of list) {
      // Emoji from JBrowser 2 and the first builds become JBrowser's own symbols.
      const name = JBIcons.name(space.icon);
      if (name && name != space.icon) {
        space.icon = name;
        changed = true;
      }
    }
    this.list = list;
    if (changed) {
      this._save();
    }
  },

  _save() {
    this._saving = true;
    Services.prefs.setStringPref(this.PREF, JSON.stringify(
      this.list.map(({ id, name, icon, color, userContextId, proxy }) => ({ id, name, icon, color, userContextId,
                                                                           proxy }))));
    this._saving = false;
  },

  /** Another window changed the spaces. */
  observe(_subject, topic) {
    if (topic == "nsPref:changed" && !this._saving) {
      const activeId = this.active?.id;
      this._load();
      this.active = this.byId(activeId) || this.list[0];
      this.apply();
    }
  },

  byId(id) {
    return this.list.find(s => s.id == id) || null;
  },

  spaceOf(tab) {
    if (!tab || tab.pinned) {
      return null;
    }
    const uc = parseInt(tab.getAttribute("usercontextid") || "0", 10);
    return this.list.find(s => s.userContextId == uc) || this.byId("home") || this.list[0];
  },

  tabsOf(space) {
    return gBrowser.tabs.filter(t => !t.pinned && !t.closing && this.spaceOf(t) == space);
  },

  handleEvent(event) {
    const tab = event.target;
    switch (event.type) {
      case "TabSelect": {
        const space = this.spaceOf(tab);
        if (space) {
          this._last.set(space.id, new WeakRef(tab));
          if (space != this.active) {
            this.active = space; // a card of another space was chosen: go there
            this.apply();
          }
        }
        break;
      }
      case "TabOpen":
        // Once Firefox has finished opening it (a card opened in front is selected after TabOpen).
        setTimeout(() => {
          if (!tab.closing && !tab.pinned && !tab.selected && !tab.hidden && this.spaceOf(tab) != this.active) {
            // Opened in the background in another space (a link from another app, say): say where it went.
            gBrowser.hideTab(tab);
            const space = this.spaceOf(tab);
            JBToast.show(`Opened in ${space.name}`, { label: "Go there", run: () => this._goTo(tab) });
          }
          this._notify();
        }, 0);
        break;
      case "SSWindowRestored":
        this.active = this.spaceOf(gBrowser.selectedTab) || this.list[0];
        this.apply();
        break;
      default:
        this.apply();
    }
  },

  /** Show the active space's cards and hide the others; recolour the window. */
  apply() {
    if (!this.active || !this.list.includes(this.active)) {
      this.active = this.list[0];
    }
    for (const tab of gBrowser.tabs) {
      if (tab.pinned || tab.closing) {
        continue;
      }
      if (this.spaceOf(tab) == this.active) {
        if (tab.hidden) {
          gBrowser.showTab(tab);
        }
      } else if (!tab.hidden && !tab.selected) {
        gBrowser.hideTab(tab);
      }
    }
    JBLook.setSpace(this.active.color, false);
    document.documentElement.setAttribute("jb-space", this.active.id);
    this._notify();
  },

  switchTo(id) {
    const space = this.byId(id);
    if (!space || this.privateWindow) {
      return;
    }
    if (space != this.active) {
      const direction = this.list.indexOf(space) < this.list.indexOf(this.active) ? "back" : "forward";
      JBCanvas._entering = direction; // its cards come in from that side (canvas.js)
      this._animate(direction);
    }
    let target = this._last.get(id)?.deref();
    if (!target || target.closing || !target.isConnected || this.spaceOf(target) != space) {
      target = this.tabsOf(space)[0];
    }
    this.active = space;
    if (target) {
      if (target.hidden) {
        gBrowser.showTab(target);
      }
      gBrowser.selectedTab = target;
    } else {
      // An empty space: its first card (a new card page, so the space never stands empty).
      gBrowser.selectedTab = this.newCard(space);
    }
    this.apply();
  },

  /** Select a card, whichever space it's in. */
  _goTo(tab) {
    if (!tab.closing) {
      gBrowser.showTab(tab);
      gBrowser.selectedTab = tab;
    }
  },

  /** The next (step 1) or previous (-1) space, round the end. */
  cycle(step) {
    const at = this.list.indexOf(this.active);
    const next = this.list[(at + step + this.list.length) % this.list.length];
    if (next && next != this.active) {
      this.switchTo(next.id);
    }
  },

  /** The card list slides in from the side of the space you go to (jbrowser.css), like its cards (canvas.js). */
  _animate(direction) {
    const root = document.documentElement;
    root.removeAttribute("jb-space-changed");
    requestAnimationFrame(() => {
      root.setAttribute("jb-space-changed", direction);
      clearTimeout(this._animTimer);
      this._animTimer = setTimeout(() => root.removeAttribute("jb-space-changed"), 320);
    });
  },

  /** A new card in ``space`` (the active one by default). */
  newCard(space = this.active, url = null) {
    return gBrowser.addTrustedTab(url || BROWSER_NEW_TAB_URL, {
      userContextId: space?.userContextId || 0,
      inBackground: false,
    });
  },

  get lazyNewCard() {
    return Services.prefs.getBoolPref("jbrowser.newCard.lazy", true);
  },

  /** "New card": the Lazy Toolbar (the card is made when you choose where to go), or a new card page. */
  openNewCard() {
    if (this.lazyNewCard && window.JBLazy) {
      JBLazy.open("new");
      return null;
    }
    const tab = this.newCard(this.active);
    gBrowser.selectedTab = tab;
    return tab;
  },

  /** New cards (the + buttons, the menu, a double-click on the card list) go through openNewCard. */
  _wrapNewTab() {
    const original = BrowserCommands.openTab;
    BrowserCommands.openTab = function (options = {}) {
      if (options.url) {
        return original.call(this, options);
      }
      if (!JBSpaces.lazyNewCard && !(JBSpaces.active?.userContextId)) {
        return original.call(this, options);
      }
      return JBSpaces.openNewCard();
    };
  },

  /**
   * Move a card to another space. A Firefox tab can't change its container, so the card is opened again in the
   * space's container, with its history (back and forward) and width, where it was; the old one closes.
   */
  moveCard(tab, space) {
    if (!tab || tab.closing || tab.pinned || !space || this.spaceOf(tab) == space || this.privateWindow) {
      return null;
    }
    JBCanvas.leaveStack(tab);
    const state = JSON.parse(SessionStore.getTabState(tab));
    // A card that has only just opened may not have its history saved yet: then it moves with its address.
    const withHistory = state.entries?.length > 0;
    const moved = gBrowser.addTrustedTab(withHistory ? "about:blank" : tab.linkedBrowser.currentURI.spec, {
      userContextId: space.userContextId || 0,
      inBackground: true,
      skipAnimation: true,
      index: tab._tPos + 1,
    });
    if (withHistory) {
      state.userContextId = space.userContextId || 0;
      SessionStore.setTabState(moved, JSON.stringify(state));
    } else if (tab.getAttribute("jb-width")) {
      JBCanvas.setWidth(moved, parseFloat(tab.getAttribute("jb-width")));
    }
    const lastHere = this.tabsOf(this.spaceOf(tab)).length == 1;
    if (lastHere) {
      // The space's only card: go with it.
      gBrowser.selectedTab = moved;
    } else {
      // Stay in this space (its next card is selected); the card is waiting in the other one.
      if (space != this.active) {
        gBrowser.hideTab(moved);
      }
      JBToast.show(`Moved to ${space.name}`, { label: "Go there", run: () => this.switchTo(space.id) });
    }
    gBrowser.removeTab(tab, { animate: false, closeWindowWithLastTab: false });
    return moved;
  },

  create({ name, icon, color } = {}) {
    const n = this.list.length;
    const space = {
      id: `space-${Date.now().toString(36)}`,
      name: name || `Space ${n + 1}`,
      icon: icon || JBIcons.NAMES[(n + 4) % JBIcons.NAMES.length],
      color: color || this.COLORS[n % this.COLORS.length],
    };
    space.userContextId = this.CIS.create(space.name, "circle", this._containerColor(space.color)).userContextId;
    this.list.push(space);
    this._save();
    this.switchTo(space.id);
    return space;
  },

  update(id, changes) {
    const space = this.byId(id);
    if (!space) {
      return;
    }
    Object.assign(space, changes);
    if (space.userContextId) {
      this.CIS.update(space.userContextId, space.name, "circle", this._containerColor(space.color));
    }
    this._save();
    this.apply();
  },

  /** Delete a space: its cards close and its cookies and site data are removed. Home stays. */
  remove(id) {
    const space = this.byId(id);
    if (!space || space.id == "home") {
      return;
    }
    const tabs = this.tabsOf(space);
    if (this.active == space) {
      this.switchTo("home");
    }
    gBrowser.removeTabs(tabs, { suppressWarnAboutClosingWindow: true });
    this.list = this.list.filter(s => s != space);
    if (space.userContextId) {
      Services.clearData.deleteDataFromOriginAttributesPattern({ userContextId: space.userContextId });
      this.CIS.remove(space.userContextId);
    }
    this._save();
    this.apply();
  },

  /** Move a space one place (step -1 or 1) in the tray. */
  reorder(id, step) {
    const at = this.list.findIndex(s => s.id == id);
    const to = at + step;
    if (at < 0 || to < 0 || to >= this.list.length) {
      return;
    }
    this.list.splice(to, 0, ...this.list.splice(at, 1));
    this._save();
    this.apply();
  },

  rename(id) {
    JBSidebar.editSpace(id);
  },

  newSpace() {
    JBSidebar.editSpace();
  },

  newIncognito() {
    OpenBrowserWindow({ private: true });
  },

  onChange(listener) {
    this._listeners.add(listener);
  },

  _notify() {
    clearTimeout(this._notifyTimer);
    this._notifyTimer = setTimeout(() => {
      for (const listener of this._listeners) {
        try {
          listener();
        } catch (e) {
          console.error(e);
        }
      }
    }, 0);
  },

  /** The nearest of Firefox's container colours (they colour the container's own indicators). */
  _containerColor(hex) {
    const options = { blue: [55, 173, 255], turquoise: [0, 199, 159], green: [81, 205, 0], yellow: [255, 203, 0],
                      orange: [255, 159, 0], red: [255, 97, 59], pink: [255, 75, 218], purple: [175, 81, 245] };
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    let best = "blue";
    let bestD = Infinity;
    for (const [name, [rr, gg, bb]] of Object.entries(options)) {
      const d = (r - rr) ** 2 + (g - gg) ** 2 + (b - bb) ** 2;
      if (d < bestD) {
        best = name;
        bestD = d;
      }
    }
    return best;
  },
};

// Spaces need the tabs: start once the window's first card exists.
window.addEventListener("load", () => setTimeout(() => {
  JBSpaces.init();
  JBCommands.add({ id: "space.new", label: "New space…", group: "Spaces", keys: "Ctrl+Shift+N",
                   keywords: "workspace container", run: () => JBSpaces.newSpace() });
  JBCommands.add({ id: "space.incognito", label: "New incognito window", group: "Spaces",
                   keys: "Ctrl+Shift+P", keywords: "private window", run: () => JBSpaces.newIncognito() });
  JBCommands.add({ id: "space.rename", label: "Edit space…", group: "Spaces", keywords: "rename name colour color icon symbol",
                   run: () => JBSpaces.rename(JBSpaces.active?.id) });
  JBCommands.add({ id: "space.next", label: "Next space", group: "Spaces", keys: "Alt+ArrowDown",
                   keywords: "switch following", run: () => JBSpaces.cycle(1) });
  JBCommands.add({ id: "space.prev", label: "Previous space", group: "Spaces", keys: "Alt+ArrowUp",
                   keywords: "switch back", run: () => JBSpaces.cycle(-1) });
  JBCommands.add({ id: "space.proxy", label: "Proxy for this space", group: "Spaces", keywords: "vpn network socks",
                   run: () => openPreferences("paneJbrowser-spaces") });
  JBCommands.add({ id: "card.move", label: "Move card to the next space", group: "Spaces",
                   keywords: "move card tab space", enabled: () => JBSpaces.list.length > 1,
                   run: () => {
                     const at = JBSpaces.list.indexOf(JBSpaces.active);
                     JBSpaces.moveCard(gBrowser.selectedTab, JBSpaces.list[(at + 1) % JBSpaces.list.length]);
                   } });
  for (let i = 1; i <= 9; i++) {
    JBCommands.add({ id: `space.go.${i}`, label: `Go to space ${i}`, group: "Spaces", keys: `Ctrl+Shift+${i}`,
                     keywords: "switch", enabled: () => JBSpaces.list.length >= i,
                     run: () => JBSpaces.switchTo(JBSpaces.list[i - 1]?.id) });
  }
}, 0), { once: true });
window.addEventListener("unload", () => JBSpaces.uninit(), { once: true });
