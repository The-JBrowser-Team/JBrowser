/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// Every JBrowser command in one registry: its label, shortcut and search keywords. The keyboard shortcuts, the
// Lazy Toolbar (lazy.js) and the shortcut sheet (hotkeys.js) all read it, so a command added here shows up
// everywhere.
//
//   JBCommands.add({ id, label, group, keys, keywords, run, enabled })
//     keys     "Ctrl+Shift+G", "F9", "Alt+5" ... (Ctrl is the Windows Ctrl key)
//     enabled  optional function: false hides the command from the Lazy Toolbar

var JBCommands = {
  _list: new Map(),
  _byKey: new Map(),

  add(command) {
    this._list.set(command.id, command);
    if (command.keys) {
      this._byKey.set(this._normalise(command.keys), command);
    }
  },

  get(id) {
    return this._list.get(id);
  },

  all() {
    return [...this._list.values()].filter(c => !c.enabled || c.enabled());
  },

  run(id, ...args) {
    const command = this._list.get(id);
    if (command) {
      try {
        command.run(...args);
      } catch (e) {
        console.error(`JBrowser command ${id}`, e);
      }
    }
  },

  /** A shortcut as people read it: arrows as arrows. */
  keyLabel(keys) {
    return (keys || "").replace(/Arrow(Up|Down|Left|Right)/g, (_, d) => ({ Up: "\u2191", Down: "\u2193", Left: "\u2190",
                                                                            Right: "\u2192" })[d]);
  },

  _normalise(keys) {
    const parts = keys.split("+").map(p => p.trim());
    const key = parts.pop();
    const mods = ["Ctrl", "Alt", "Shift"].filter(m => parts.includes(m));
    return [...mods, key.length == 1 ? key.toUpperCase() : key].join("+");
  },

  _fromEvent(event) {
    const mods = [];
    if (event.ctrlKey) {
      mods.push("Ctrl");
    }
    if (event.altKey) {
      mods.push("Alt");
    }
    if (event.shiftKey) {
      mods.push("Shift");
    }
    let key = event.key;
    if (/^Digit\d$/.test(event.code)) {
      key = event.code.slice(5); // Shift+1 is "!": use the key's own digit
    } else if (/^Key[A-Z]$/.test(event.code)) {
      key = event.code.slice(3);
    } else if (event.code == "Slash") {
      key = "/";
    }
    return [...mods, key.length == 1 ? key.toUpperCase() : key].join("+");
  },

  /** The window's shortcuts, before Firefox's own (capture phase); a matched one is Firefox's no more. */
  handleEvent(event) {
    if (event.type != "keydown" || event.repeat && !this._repeatable(event)) {
      return;
    }
    const command = this._byKey.get(this._fromEvent(event));
    if (!command || (command.enabled && !command.enabled())) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.run(command.id, event);
  },

  _repeatable(event) {
    return event.altKey && /^Digit\d$/.test(event.code);
  },

  init() {
    window.addEventListener("keydown", this, true);
    this._addBuiltIns();
  },

  _addBuiltIns() {
    const add = c => this.add(c);
    const doCommand = id => document.getElementById(id)?.doCommand();
    const WHERE = { left: "to the left", right: "to the right", up: "above", down: "below" };
    // Cards
    add({ id: "card.new", label: "New card", group: "Cards", keys: "Ctrl+T", keywords: "tab open add lazy",
          run: () => JBSpaces.openNewCard() });
    add({ id: "card.newPage", label: "New card page", group: "Cards",
          keywords: "tab open blank home start", run: () => {
            gBrowser.selectedTab = JBSpaces.newCard(JBSpaces.active);
          } });
    add({ id: "card.close", label: "Close card", group: "Cards", keywords: "tab remove",
          run: () => JBCanvas.close(gBrowser.selectedTab) });
    add({ id: "card.reopen", label: "Reopen the last closed card", group: "Cards", keywords: "undo restore archive",
          run: () => SessionWindowUI.undoCloseTab(window) });
    add({ id: "archive", label: "Recently closed cards", group: "Cards",
          keywords: "archive closed restore undo history", run: () => JBLazy.open("archive") });
    add({ id: "card.duplicate", label: "Duplicate card", group: "Cards", keywords: "copy clone tab",
          run: () => gBrowser.duplicateTab(gBrowser.selectedTab) });
    add({ id: "card.mute", label: "Mute or unmute card", group: "Cards", keywords: "sound audio silence",
          run: () => gBrowser.selectedTab.toggleMuteAudio() });
    add({ id: "card.copyAddress", label: "Copy address", group: "Cards", keywords: "url link clipboard",
          run: () => {
            Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper)
              .copyString(gBrowser.selectedBrowser.currentURI.displaySpec);
            JBToast.show("Address copied");
          } });
    add({ id: "card.hibernate", label: "Put other cards to sleep", group: "Cards",
          keywords: "hibernate sleep discard unload memory",
          run: () => {
            const tabs = gBrowser.visibleTabs.filter(t => JBMemory.canSleep(t));
            tabs.forEach(t => JBMemory.hibernate(t));
            JBToast.show(tabs.length ? `${tabs.length} card${tabs.length == 1 ? "" : "s"} asleep`
                                     : "No cards can sleep right now");
          } });
    for (const [key, width] of [["1", 10], ["2", 20], ["3", 30], ["4", 40], ["5", 50], ["6", 60], ["7", 70],
                                ["8", 80], ["9", 90], ["0", 100]]) {
      add({ id: `card.width.${width}`, label: `Card width ${width}%`, group: "Cards", keys: `Alt+${key}`,
            keywords: "size resize narrow wide", run: () => JBCanvas.setWidth(gBrowser.selectedTab, width) });
    }
    // The canvas
    add({ id: "canvas.fit", label: "Fit all cards", group: "Canvas", keys: "Alt+Shift+F",
          keywords: "even tile arrange side width", run: () => JBCanvas.fit() });
    add({ id: "canvas.stack", label: "Stack or unstack card", group: "Canvas", keys: "Alt+Shift+S",
          keywords: "split above below column pile", run: () => JBCanvas.toggleStack() });
    for (const [key, direction] of [["ArrowLeft", "left"], ["ArrowRight", "right"], ["ArrowUp", "up"], ["ArrowDown", "down"]]) {
      add({ id: `canvas.focus.${direction}`, label: `Go to the card ${WHERE[direction]}`, group: "Canvas",
            keys: `Ctrl+Alt+${key}`, keywords: "focus select next previous", run: () => JBCanvas.focus(direction) });
      add({ id: `canvas.move.${direction}`, label: `Move card ${direction}`, group: "Canvas",
            keys: `Ctrl+Alt+Shift+${key}`, keywords: "reorder order swap", run: () => JBCanvas.move(direction) });
    }
    add({ id: "card.reader", label: "Reading mode", group: "Page", keys: "F9", keywords: "reader article",
          run: () => {
            if (gBrowser.selectedBrowser.isArticle || gBrowser.selectedBrowser.currentURI.spec.startsWith("about:reader")) {
              doCommand("View:ReaderView");
            } else {
              JBToast.show("No article on this page");
            }
          } });
    // The page
    add({ id: "page.reload", label: "Reload", group: "Page", keywords: "refresh", run: () => BrowserCommands.reload() });
    add({ id: "page.hardReload", label: "Reload without cache", group: "Page", keywords: "refresh hard force",
          run: () => BrowserCommands.reloadSkipCache() });
    add({ id: "page.find", label: "Find in page", group: "Page", keywords: "search text", run: () => doCommand("cmd_find") });
    add({ id: "page.zoomIn", label: "Zoom in", group: "Page", keywords: "bigger larger", run: () => FullZoom.enlarge() });
    add({ id: "page.zoomOut", label: "Zoom out", group: "Page", keywords: "smaller", run: () => FullZoom.reduce() });
    add({ id: "page.zoomReset", label: "Reset zoom", group: "Page", keywords: "zoom 100",
          run: () => FullZoom.reset() });
    add({ id: "page.print", label: "Print…", group: "Page", keywords: "pdf paper",
          run: () => PrintUtils.startPrintWindow(gBrowser.selectedBrowser.browsingContext) });
    add({ id: "page.save", label: "Save page as…", group: "Page", keywords: "download html", run: () => doCommand("Browser:SavePage") });
    add({ id: "page.screenshot", label: "Screenshot", group: "Page", keywords: "capture picture image",
          run: () => doCommand("Browser:Screenshot") });
    add({ id: "page.source", label: "Page source", group: "Page", keywords: "html view code",
          run: () => doCommand("View:PageSource") });
    add({ id: "page.bookmark", label: "Bookmark page…", group: "Page", keywords: "star save",
          run: () => doCommand("Browser:AddBookmarkAs") });
    add({ id: "page.fullscreen", label: "Full screen", group: "Page", keywords: "fullscreen kiosk",
          run: () => doCommand("View:FullScreen") });
    // Views
    add({ id: "lazy.open", label: "Lazy Toolbar", group: "JBrowser", keys: "Ctrl+K", keywords: "command palette",
          run: () => JBLazy.open("current") });
    add({ id: "lazy.new", label: "Lazy Toolbar in a new card", group: "JBrowser",
          keywords: "new card tab", run: () => JBLazy.open("new") });
    add({ id: "gallery", label: "Gallery", group: "JBrowser", keys: "Ctrl+Shift+G", keywords: "overview grid all",
          run: () => JBGallery.toggle() });
    add({ id: "hotkeys", label: "Keyboard shortcuts", group: "JBrowser", keys: "Ctrl+/", keywords: "keys help",
          run: () => JBHotkeys.toggle() });
    add({ id: "sidebar.toggle", label: "Narrow or full sidebar", group: "JBrowser", keys: "Ctrl+Shift+S",
          keywords: "collapse expand panel", run: () => SidebarController.handleToolbarButtonClick() });
    add({ id: "window.new", label: "New window", group: "JBrowser", keywords: "open", run: () => OpenBrowserWindow() });
    add({ id: "history.clear", label: "Clear recent history…", group: "JBrowser", keywords: "delete cookies cache privacy",
          run: () => doCommand("Tools:Sanitize") });
    add({ id: "processes", label: "Task manager", group: "JBrowser",
          keywords: "processes cpu ram performance", run: () => switchToTabHavingURI("about:processes", true) });
    add({ id: "userscripts", label: "User scripts and styles", group: "JBrowser", keywords: "javascript css custom",
          run: () => openPreferences("paneJbrowser-scripts") });
    add({ id: "import.jbrowser2", label: "Import from JBrowser 2", group: "JBrowser", keywords: "migrate bring",
          run: () => openPreferences("paneJbrowser-import") });
    add({ id: "settings", label: "Settings", group: "JBrowser", keywords: "preferences options",
          run: () => openPreferences() });
    add({ id: "settings.jbrowser", label: "JBrowser settings", group: "JBrowser",
          keywords: "preferences appearance material tint", run: () => openPreferences("paneJbrowser") });
    add({ id: "history", label: "History", group: "JBrowser", keywords: "visited",
          run: () => SidebarController.show("viewHistorySidebar") });
    add({ id: "bookmarks", label: "Bookmarks", group: "JBrowser", keywords: "favourites saved",
          run: () => SidebarController.show("viewBookmarksSidebar") });
    add({ id: "downloads", label: "Downloads", group: "JBrowser", keywords: "files",
          run: () => BrowserCommands.downloadsUI() });
    add({ id: "passwords", label: "Passwords", group: "JBrowser", keywords: "logins",
          run: () => LoginHelper.openPasswordManager(window, { entryPoint: "mainmenu" }) });
    add({ id: "updates.check", label: "Check for updates", group: "JBrowser", keywords: "version new upgrade",
          run: async () => {
            const { JBUpdates } = ChromeUtils.importESModule("chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs");
            const state = await JBUpdates.check();
            if (state == "available") {
              JBToast.show(`JBrowser ${JBUpdates.version} is out`,
                           { label: "Update", run: () => openTrustedLinkIn(JBUpdates.PAGE, "tab") });
            } else {
              JBToast.show(state == "failed" ? "Couldn't reach GitHub" : "JBrowser is up to date");
            }
          } });
    add({ id: "welcome", label: "Welcome", group: "JBrowser", keywords: "tour introduction start",
          run: () => JBWelcome.show() });
    add({ id: "addons", label: "Extensions", group: "JBrowser", keywords: "add-ons ublock",
          run: () => BrowserAddonUI.openAddonsMgr() });
    // Look
    for (const [material, name, words] of [["acrylic", "Acrylic", "translucent glass blur windows"],
                                           ["mica", "Mica", "wallpaper tint windows"],
                                           ["solid", "Solid", "opaque plain"]]) {
      add({ id: `look.${material}`, label: `Look: ${name}`, group: "Look", keywords: `material ${words}`,
            run: () => Services.prefs.setStringPref("jbrowser.material", material) });
    }
    for (const [key, name] of JBLook.TINT_NAMES) {
      add({ id: `look.tint.${key}`, label: `Colour: ${name}`, group: "Look", keywords: "tint color colour",
            run: () => Services.prefs.setStringPref("jbrowser.tint", key) });
    }
  },
};

/** A short message at the bottom of the window, with a way to act on it: JBToast.show("Card closed",
 * { label: "Undo", run }). */
var JBToast = {
  show(text, action = null) {
    const h = (tag, cls) => {
      const el = document.createElementNS("http://www.w3.org/1999/xhtml", tag);
      el.className = cls;
      return el;
    };
    let toast = document.getElementById("jb-toast");
    if (!toast) {
      toast = h("div", "");
      toast.id = "jb-toast";
      toast.setAttribute("role", "status");
      toast.addEventListener("mouseenter", () => clearTimeout(this._timer));
      toast.addEventListener("mouseleave", () => this._hideIn(1200));
      document.documentElement.appendChild(toast);
      toast.getBoundingClientRect(); // so the first one slides in too
    }
    const label = h("span", "jb-toast-text");
    label.textContent = text;
    toast.replaceChildren(label);
    if (action) {
      const button = h("button", "jb-toast-action");
      button.textContent = action.label;
      button.addEventListener("click", () => {
        this._hideIn(0);
        action.run();
      });
      toast.append(button);
    }
    toast.classList.add("visible");
    this._hideIn(action ? 5000 : 2200);
  },

  _hideIn(ms) {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => document.getElementById("jb-toast")?.classList.remove("visible"), ms);
  },
};

/** Shows and hides JBrowser's overlays (the Lazy Toolbar, the Gallery, the shortcut sheet, the welcome).
 * Firefox's address bar is drawn in the top layer, above everything else in the window; while an overlay is open
 * it is asked to stay in the toolbar, as Firefox asks it for its own dialogs. */
var JBOverlay = {
  _open: new Set(),

  isOpen(el) {
    return !!el && this._open.has(el);
  },

  show(el) {
    el._jbLeaving?.cancel();
    el._jbLeaving = null;
    el.hidden = false;
    if (this._open.has(el)) {
      return;
    }
    for (const other of [...this._open]) {
      other._jbClose?.(); // one at a time
    }
    this._open.add(el);
    document.documentElement.setAttribute("jb-floating", "true"); // the panel's glass blurs the live pages (jbrowser.css)
    if (this._open.size == 1) {
      for (const urlbar of document.querySelectorAll("moz-urlbar")) {
        urlbar.view?.close();
        urlbar.incrementBreakoutBlockerCount();
      }
    }
  },

  /** Hide it; it fades away quickly (``instant``: at once). */
  hide(el, instant = false) {
    if (!this._open.delete(el)) {
      el.hidden = true;
      return;
    }
    if (!this._open.size) {
      for (const urlbar of document.querySelectorAll("moz-urlbar")) {
        urlbar.decrementBreakoutBlockerCount();
      }
    }
    const done = () => {
      el._jbLeaving = null;
      el.hidden = true;
      if (!this._open.size) {
        document.documentElement.removeAttribute("jb-floating");
      }
    };
    if (instant || JBCanvas.still) {
      done();
      return;
    }
    // The panels fade, not the overlay (it can't have an opacity: see .jb-overlay in jbrowser.css).
    const fades = [...el.children].map(c => c.animate([{ opacity: 1 }, { opacity: 0 }],
                                                      { duration: 110, easing: "ease-in", fill: "forwards" }));
    if (!fades.length) {
      done();
      return;
    }
    el._jbLeaving = { cancel: () => fades.forEach(a => a.cancel()) };
    fades[0].onfinish = () => {
      done();
      fades.forEach(a => a.cancel());
    };
  },
};
JBCommands.init();
