/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// Favourites, as in JBrowser 2: sites you keep coming back to, as tiles at the top of the sidebar, the same in every
// space. A favourite opens in the space you're in: clicking it goes to the card opened from it there, or opens one
// (with that space's own logins). Up to 16.
//
// The list is the pref jbrowser.favourites (JSON): [{ id, url, title }]. A card opened from a favourite carries the
// favourite's id (attribute jb-fav, kept with the session).

var JBFavourites = {
  PREF: "jbrowser.favourites",
  KEY: "jbFav",
  MAX: 16,
  list: [],
  _listeners: new Set(),

  init() {
    this._load();
    Services.prefs.addObserver(this.PREF, this);
    gBrowser.tabContainer.addEventListener("SSTabRestoring", this);
    window.addEventListener("SSWindowStateReady", this);
    for (const type of ["TabSelect", "TabClose", "TabOpen"]) {
      gBrowser.tabContainer.addEventListener(type, () => this._notify());
    }
  },

  uninit() {
    Services.prefs.removeObserver(this.PREF, this);
  },

  _load() {
    try {
      const list = JSON.parse(Services.prefs.getStringPref(this.PREF, "[]"));
      this.list = Array.isArray(list) ? list.filter(f => f && f.url) : [];
    } catch (e) {
      this.list = [];
    }
  },

  _save() {
    Services.prefs.setStringPref(this.PREF, JSON.stringify(this.list.map(({ id, url, title }) => ({ id, url, title }))));
  },

  observe() {
    this._load();
    this._notify();
  },

  handleEvent(event) {
    for (const tab of event.type == "SSTabRestoring" ? [event.target] : gBrowser.tabs) {
      const id = SessionStore.getCustomTabValue(tab, this.KEY);
      if (id) {
        tab.setAttribute("jb-fav", id);
      }
    }
    this._notify();
  },

  byId(id) {
    return this.list.find(f => f.id == id) || null;
  },

  label(fav) {
    if (fav.title) {
      return fav.title;
    }
    try {
      return new URL(fav.url).host.replace(/^www\./, "");
    } catch (e) {
      return fav.url;
    }
  },

  /** The cards of the active space opened from ``fav``. */
  tabsOf(fav) {
    return gBrowser.tabs.filter(t => !t.closing && t.getAttribute("jb-fav") == fav.id &&
                                     JBSpaces.spaceOf(t) == JBSpaces.active);
  },

  add(url, title = "") {
    if (!/^(https?|file):/i.test(url || "")) {
      JBToast.show("Only web pages can be favourites");
      return null;
    }
    const existing = this.list.find(f => f.url == url);
    if (existing) {
      return existing;
    }
    if (this.list.length >= this.MAX) {
      JBToast.show(`Favourites are full (${this.MAX})`);
      return null;
    }
    const fav = { id: Math.random().toString(36).slice(2, 14), url, title };
    this.list.push(fav);
    this._save();
    return fav;
  },

  /** The selected card becomes a favourite (and stays its card). */
  addCard(tab = gBrowser.selectedTab) {
    const browser = tab.linkedBrowser;
    const fav = this.add(browser.currentURI?.spec, tab.label);
    if (fav) {
      this._tag(tab, fav);
      JBToast.show("Added to favourites");
    }
    return fav;
  },

  remove(id) {
    this.list = this.list.filter(f => f.id != id);
    for (const tab of gBrowser.tabs) {
      if (tab.getAttribute("jb-fav") == id) {
        tab.removeAttribute("jb-fav");
        SessionStore.deleteCustomTabValue(tab, this.KEY);
      }
    }
    this._save();
  },

  rename(id) {
    const fav = this.byId(id);
    if (!fav) {
      return;
    }
    const value = { value: this.label(fav) };
    if (Services.prompt.prompt(window, "Rename favourite", "Name:", value, null, {})) {
      fav.title = value.value.trim();
      this._save();
    }
  },

  move(id, index) {
    const fav = this.byId(id);
    if (!fav) {
      return;
    }
    this.list = this.list.filter(f => f != fav);
    this.list.splice(Math.max(0, Math.min(index, this.list.length)), 0, fav);
    this._save();
  },

  /** Go to the favourite's card in this space, or open one (forceNew: always a new one). */
  open(fav, { forceNew = false } = {}) {
    let tab = forceNew ? null : this.tabsOf(fav)[0];
    if (!tab) {
      tab = JBSpaces.newCard(JBSpaces.active, fav.url);
      this._tag(tab, fav);
    } else if (tab.hidden) {
      gBrowser.showTab(tab);
    }
    gBrowser.selectedTab = tab;
  },

  _tag(tab, fav) {
    tab.setAttribute("jb-fav", fav.id);
    SessionStore.setCustomTabValue(tab, this.KEY, fav.id);
  },

  onChange(listener) {
    this._listeners.add(listener);
  },

  _notify() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this._listeners.forEach(l => {
      try {
        l();
      } catch (e) {
        console.error(e);
      }
    }), 0);
  },
};

window.addEventListener("load", () => setTimeout(() => {
  JBFavourites.init();
  JBCommands.add({ id: "favourite.add", label: "Add to favourites", group: "Cards",
                   keywords: "favourite favorite pin star sidebar",
                   run: () => JBFavourites.addCard() });
  JBCommands.add({ id: "favourite.remove", label: "Remove from favourites", group: "Cards",
                   keywords: "favourite favorite unpin",
                   enabled: () => !!gBrowser.selectedTab.getAttribute("jb-fav"),
                   run: () => JBFavourites.remove(gBrowser.selectedTab.getAttribute("jb-fav")) });
}, 0), { once: true });
window.addEventListener("unload", () => JBFavourites.uninit(), { once: true });
