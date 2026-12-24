/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// JBrowser's sidebar, around Firefox's vertical card list. It is a plate of its own, from the top of the window to
// the bottom, beside the ribbon (jbrowser.css), and holds, from the top:
//   header      the JBrowser logo (JBrowser's settings), a clock, compact mode and collapse
//   favourites  tiles, the same in every space (favourites.js)
//   the space   the active space's icon, name and number of cards, with the Gallery and the space's menu
//   cards       Firefox's vertical card list, with "New card"
//   tools       Firefox's sidebar tools (history, bookmarks, ...)
//   spaces      a tray with one tile per space: click to switch, scroll to move through them, right-click for the
//               space's menu, drop a card on one to move it there; + for a new space
// Collapsed, the sidebar shows icons only. Compact mode (Ctrl+B) hides it; pointing at the window's left edge, or
// the sidebar button on the ribbon, slides it in over the canvas.
//
// Rendering updates the tiles that are there instead of making new ones, so they can move and change colour.

var JBSidebar = {
  HTML: "http://www.w3.org/1999/xhtml",
  COMPACT_PREF: "jbrowser.sidebar.compact",
  TAB_TYPE: "application/x-moz-tabbrowser-tab",
  _spaceButtons: new Map(), // space id -> its tile
  _favTiles: new Map(), // favourite id -> its tile

  h(tag, props = {}, ...children) {
    const el = document.createElementNS(this.HTML, tag);
    for (const [k, v] of Object.entries(props)) {
      if (k == "class") {
        el.className = v;
      } else if (k.startsWith("on")) {
        el.addEventListener(k.slice(2), v);
      } else if (v !== undefined && v !== null && v !== false) {
        el.setAttribute(k, v === true ? "" : v);
      }
    }
    el.append(...children.filter(c => c !== null && c !== undefined));
    return el;
  },

  init() {
    this.main = document.querySelector("sidebar-main");
    this.container = document.getElementById("sidebar-container");
    if (!this.main || !this.container) {
      return;
    }
    this._styleShadow();
    this._buildHeader();
    this._buildUpdate();
    this._buildFavourites();
    this._buildSpaceHead();
    this._buildSpaces();
    this._buildMenus();
    this._buildPeek();
    // JBrowser's words: cards, not tabs. "New card" opens the Lazy Toolbar (spaces.js).
    for (const id of ["vertical-tabs-newtab-button", "tabs-newtab-button"]) {
      const button = document.getElementById(id);
      if (button) {
        button.removeAttribute("data-l10n-id");
        button.setAttribute("label", "New card");
        button.setAttribute("tooltiptext", "New card (Ctrl+T)");
        button.removeAttribute("tooltip");
      }
    }
    JBSpaces.onChange(() => this.render());
    JBFavourites.onChange(() => this.renderFavourites());
    for (const type of ["TabOpen", "TabClose", "TabMove", "TabPinned", "TabUnpinned", "TabSelect"]) {
      gBrowser.tabContainer.addEventListener(type, () => this._scheduleRender());
    }
    Services.prefs.addObserver(this.COMPACT_PREF, this);
    window.addEventListener("unload", () => {
      Services.prefs.removeObserver(this.COMPACT_PREF, this);
      clearTimeout(this._clockTimer);
    }, { once: true });
    this._observeLayout();
    this.applyCompact();
    this.render();
  },

  observe() {
    this.applyCompact();
  },

  /** Firefox's sidebar draws its tools in a shadow tree: put them above JBrowser's spaces, which end the sidebar. */
  _styleShadow() {
    const root = this.main.shadowRoot;
    if (!root) {
      setTimeout(() => this._styleShadow(), 50);
      return;
    }
    // The wrapper is a flex column (its slot's children are its items): JBrowser's parts are ordered 1 to 4 and 7
    // (jbrowser.css), Firefox's tools 5 and 6.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      #sidebar-tools-and-extensions-splitter { order: 5; }
      .buttons-wrapper { order: 6; }
    `);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  },

  _iconButton(cls, title, run) {
    return this.h("button", { class: `jb-icon-button ${cls}`, title, "aria-label": title.replace(/ \(.*/, ""), onclick: run });
  },

  // ---------------------------------------------------------------- header
  _buildHeader() {
    this.clock = this.h("span", { class: "jb-clock", role: "timer", "aria-live": "off" });
    const header = this.h("div", { id: "jb-sidebar-header", slot: "tabstrip" },
      this.h("button", { class: "jb-logo", title: "JBrowser settings", onclick: () => openPreferences("paneJbrowser") },
        this.h("img", { src: "chrome://branding/content/icon48.png", alt: "" })),
      this.clock,
      this._iconButton("jb-compact-button", "Compact mode (Ctrl+B)", () => this.toggleCompact()),
      this._iconButton("jb-collapse", "Narrow or full (Ctrl+Shift+S)", () => SidebarController.handleToolbarButtonClick()));
    this.main.prepend(header);
    this._tick();
  },

  _tick() {
    const now = new Date();
    this.clock.textContent = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
    this.clock.title = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    // Again at the start of the next minute.
    this._clockTimer = setTimeout(() => this._tick(), 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
  },

  // ---------------------------------------------------------------- a newer JBrowser
  _buildUpdate() {
    const { JBUpdates } = ChromeUtils.importESModule("chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs");
    const button = this.h("button", { id: "jb-update", class: "jb-button jb-primary", slot: "tabstrip", hidden: true,
                                      onclick: () => openTrustedLinkIn(JBUpdates.PAGE, "tab") }, this.h("span"));
    const show = () => {
      button.hidden = !JBUpdates.version;
      button.firstChild.textContent = "Update";
      button.title = `JBrowser ${JBUpdates.version} is out`;
    };
    this.main.append(button);
    Services.obs.addObserver(show, JBUpdates.TOPIC);
    window.addEventListener("unload", () => Services.obs.removeObserver(show, JBUpdates.TOPIC), { once: true });
    show();
  },

  // ---------------------------------------------------------------- favourites
  _buildFavourites() {
    this.favourites = this.h("div", { id: "jb-favourites", slot: "tabstrip", role: "list", "aria-label": "Favourites",
      ondragover: e => this._dragOver(e, this.favourites),
      ondragleave: () => this.favourites.removeAttribute("drop"),
      ondrop: e => {
        this.favourites.removeAttribute("drop");
        const tab = this._draggedTab(e);
        if (tab) {
          e.preventDefault();
          JBFavourites.addCard(tab);
        }
      },
    });
    document.getElementById("vertical-tabs").before(this.favourites);
  },

  renderFavourites() {
    if (!this.favourites) {
      return;
    }
    const selected = gBrowser.selectedTab.getAttribute("jb-fav");
    const tiles = JBFavourites.list.map(fav => {
      let tile = this._favTiles.get(fav.id);
      if (!tile) {
        const now = () => JBFavourites.byId(fav.id) || fav;
        tile = this.h("button", {
          class: "jb-fav", role: "listitem",
          onclick: e => JBFavourites.open(now(), { forceNew: e.ctrlKey }),
          onauxclick: e => e.button == 1 && JBFavourites.open(now(), { forceNew: true }),
          oncontextmenu: e => this._openFavMenu(e, now()),
        }, JBIcons.site(fav.url));
        this._favTiles.set(fav.id, tile);
      }
      const open = JBFavourites.tabsOf(fav);
      JBIcons.setSite(tile.firstChild, fav.url, open[0]?.getAttribute("image"));
      tile.title = JBFavourites.label(fav);
      tile.toggleAttribute("open", open.length > 0);
      tile.toggleAttribute("selected", selected == fav.id);
      return tile;
    });
    this._place(this.favourites, tiles, this._favTiles);
    this.favourites.hidden = !tiles.length || JBSpaces.privateWindow;
  },

  /** Make ``parent`` hold exactly ``nodes``, in order, touching only what changed. */
  _place(parent, nodes, cache) {
    nodes.forEach((node, i) => {
      if (parent.children[i] != node) {
        parent.insertBefore(node, parent.children[i] || null);
      }
    });
    while (parent.children.length > nodes.length) {
      parent.lastElementChild.remove();
    }
    for (const [id, node] of cache) {
      if (!node.isConnected) {
        cache.delete(id);
      }
    }
  },

  // ---------------------------------------------------------------- the space's heading
  _buildSpaceHead() {
    this.headName = this.h("span", { class: "jb-space-head-name",
                                     ondblclick: () => JBSpaces.rename(JBSpaces.active?.id) });
    this.spaceHead = this.h("div", { id: "jb-space-head", slot: "tabstrip" },
      this.h("span"), this.headName,
      this._iconButton("jb-gallery-button", "Gallery (Ctrl+Shift+G)", () => JBGallery.toggle()),
      this._iconButton("jb-menu-button", "Space menu", e => this._openSpaceMenu(e, JBSpaces.active, e.currentTarget)));
    document.getElementById("vertical-tabs").before(this.spaceHead);
  },

  // ---------------------------------------------------------------- spaces, at the bottom
  _buildSpaces() {
    this.marker = this.h("span", { class: "jb-space-marker" });
    this.spacesBar = this.h("div", { id: "jb-spaces", slot: "tabstrip", role: "tablist", "aria-label": "Spaces",
      onwheel: e => {
        // Scroll over the spaces to move through them.
        if (Math.abs(e.deltaY) < 1 || JBSpaces.privateWindow) {
          return;
        }
        e.preventDefault();
        const now = Date.now();
        if (now - (this._lastWheel || 0) < 250) {
          return;
        }
        this._lastWheel = now;
        JBSpaces.cycle(e.deltaY > 0 ? 1 : -1);
      },
      onkeydown: e => {
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
          const buttons = [...this.spacesBar.querySelectorAll(".jb-space-button")];
          const at = buttons.indexOf(document.activeElement);
          const step = e.key == "ArrowLeft" || e.key == "ArrowUp" ? -1 : 1;
          buttons[(at + step + buttons.length) % buttons.length]?.focus();
          e.preventDefault();
        }
      },
    });
    this.addButton = this.h("button", { class: "jb-space-button jb-space-add", title: "New space (Ctrl+Shift+N)",
                                        "aria-label": "New space", tabindex: "-1", onclick: () => JBSpaces.newSpace() });
    this.main.append(this.spacesBar);
    new ResizeObserver(() => this._placeMarker()).observe(this.spacesBar);
  },

  _scheduleRender() {
    if (!this._renderTimer) {
      this._renderTimer = setTimeout(() => {
        this._renderTimer = 0;
        this.render();
      }, 30);
    }
  },

  render() {
    this.renderSpaces();
    this.renderFavourites();
  },

  _makeSpaceButton(id) {
    const space = () => JBSpaces.byId(id);
    const button = this.h("button", {
      class: "jb-space-button", role: "tab", "data-space": id,
      onclick: () => JBSpaces.switchTo(id),
      ondblclick: () => JBSpaces.rename(id),
      oncontextmenu: e => this._openSpaceMenu(e, space()),
      ondragover: e => this._dragOver(e, button),
      ondragleave: () => button.removeAttribute("drop"),
      ondrop: e => {
        button.removeAttribute("drop");
        const tab = this._draggedTab(e);
        if (tab) {
          e.preventDefault();
          JBSpaces.moveCard(tab, space());
        }
      },
    });
    return button;
  },

  /** The icon in ``holder`` shows ``space``: recoloured where it is, or replaced when the symbol changed. */
  _updateIcon(holder, space) {
    const old = holder.querySelector(".jb-tile-icon");
    if (old && old.dataset.icon == space.icon) {
      old.style.setProperty("--tile", space.color);
      return;
    }
    const icon = JBIcons.tile(space);
    icon.dataset.icon = space.icon;
    old ? old.replaceWith(icon) : holder.prepend(icon);
  },

  renderSpaces() {
    if (!this.spacesBar) {
      return;
    }
    const active = JBSpaces.active;
    const count = space => JBSpaces.privateWindow ? gBrowser.visibleTabs.filter(t => !t.pinned).length
                                                  : JBSpaces.tabsOf(space).length;
    const cards = n => `${n} card${n == 1 ? "" : "s"}`;
    if (active) {
      const n = count(active);
      if (!this.spaceHead.querySelector(".jb-tile-icon")) {
        this.spaceHead.firstElementChild.remove();
      }
      this._updateIcon(this.spaceHead, active);
      this.headName.replaceChildren(active.name, this.h("span", { class: "jb-space-head-count", title: cards(n) }, String(n)));
    }
    const buttons = JBSpaces.list.map((space, i) => {
      let button = this._spaceButtons.get(space.id);
      if (!button) {
        button = this._makeSpaceButton(space.id);
        this._spaceButtons.set(space.id, button);
      }
      const on = space == active;
      button.setAttribute("aria-selected", on ? "true" : "false");
      button.setAttribute("aria-label", space.name);
      button.setAttribute("tabindex", on ? "0" : "-1");
      button.toggleAttribute("active", on);
      button.title = `${space.name}, ${cards(count(space))}${i < 9 ? ` (Ctrl+Shift+${i + 1})` : ""}`;
      this._updateIcon(button, space);
      return button;
    });
    const all = [this.marker, ...buttons];
    if (!JBSpaces.privateWindow) {
      all.push(this.addButton);
    }
    this._place(this.spacesBar, all, this._spaceButtons);
    this._placeMarker();
  },

  /** The raised plate slides under the active space's tile. */
  _placeMarker() {
    const button = this._spaceButtons.get(JBSpaces.active?.id);
    this.marker.hidden = !button?.isConnected;
    if (!this.marker.hidden) {
      this.marker.style.transform = `translate(${button.offsetLeft}px, ${button.offsetTop}px)`;
    }
  },

  // ---------------------------------------------------------------- dragging cards onto spaces and favourites
  _draggedTab(event) {
    const dt = event.dataTransfer;
    if (!dt?.types.includes(this.TAB_TYPE)) {
      return null;
    }
    // The dragged card, as this window's own tab (found by its panel: a card from another window has none here).
    const dragged = dt.mozGetDataAt(this.TAB_TYPE, 0);
    const panel = dragged?.getAttribute?.("linkedpanel") && document.getElementById(dragged.getAttribute("linkedpanel"));
    const tab = panel?.querySelector("browser") && gBrowser.getTabForBrowser(panel.querySelector("browser"));
    return tab && !tab.closing ? tab : null;
  },

  _dragOver(event, target) {
    if (event.dataTransfer?.types.includes(this.TAB_TYPE)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      target.setAttribute("drop", "true");
    }
  },

  // ---------------------------------------------------------------- menus
  _buildMenus() {
    const xul = t => document.createXULElement(t);
    const item = (menu, label, fn) => {
      const mi = xul("menuitem");
      mi.setAttribute("label", label);
      mi.addEventListener("command", fn);
      menu.appendChild(mi);
      return mi;
    };
    // A space.
    const menu = xul("menupopup");
    menu.id = "jb-space-menu";
    item(menu, "New card", () => {
      JBSpaces.switchTo(this._menuSpace.id);
      JBCommands.run("card.new");
    });
    menu.appendChild(xul("menuseparator"));
    item(menu, "Edit…", () => this.editSpace(this._menuSpace.id));
    item(menu, "Proxy…", () => openPreferences("paneJbrowser-spaces"));
    this._leftItem = item(menu, "Move left", () => JBSpaces.reorder(this._menuSpace.id, -1));
    this._rightItem = item(menu, "Move right", () => JBSpaces.reorder(this._menuSpace.id, 1));
    menu.appendChild(xul("menuseparator"));
    this._deleteItem = item(menu, "Delete…", () => this.confirmDelete(this._menuSpace));
    // A favourite.
    const favMenu = xul("menupopup");
    favMenu.id = "jb-fav-menu";
    item(favMenu, "Open in a new card", () => JBFavourites.open(this._menuFav, { forceNew: true }));
    favMenu.appendChild(xul("menuseparator"));
    item(favMenu, "Rename…", () => JBFavourites.rename(this._menuFav.id));
    item(favMenu, "Move left", () => JBFavourites.move(this._menuFav.id, JBFavourites.list.indexOf(this._menuFav) - 1));
    item(favMenu, "Move right", () => JBFavourites.move(this._menuFav.id, JBFavourites.list.indexOf(this._menuFav) + 1));
    favMenu.appendChild(xul("menuseparator"));
    item(favMenu, "Remove", () => JBFavourites.remove(this._menuFav.id));
    document.getElementById("mainPopupSet").append(menu, favMenu);
    this.menu = menu;
    this.favMenu = favMenu;
    this._extendTabMenu(xul);
  },

  confirmDelete(space) {
    const n = JBSpaces.tabsOf(space).length;
    if (Services.prompt.confirm(window, `Delete ${space.name}?`,
      `${n ? `Its ${n == 1 ? "card closes" : `${n} cards close`}, and its` : "Its"} cookies and logins are deleted. ` +
      "This can't be undone.")) {
      JBSpaces.remove(space.id);
    }
  },

  /** Cards: "Stack", "Move to space" and "Add to favourites" in Firefox's card menu, instead of its container items. */
  _extendTabMenu(xul) {
    const tabMenu = document.getElementById("tabContextMenu");
    if (!tabMenu) {
      return;
    }
    const make = (id, label, run) => {
      const mi = xul("menuitem");
      mi.id = id;
      mi.setAttribute("label", label);
      mi.addEventListener("command", run);
      return mi;
    };
    const move = xul("menu");
    move.id = "jb-move-to-space";
    move.setAttribute("label", "Move to space");
    const movePopup = xul("menupopup");
    move.appendChild(movePopup);
    const stack = make("jb-tab-stack", "Stack", () => JBCanvas.toggleStack(TabContextMenu.contextTab));
    const fav = make("jb-tab-favourite", "Add to favourites", () => JBFavourites.addCard(TabContextMenu.contextTab));
    const anchor = document.getElementById("context_reopenInContainer") || tabMenu.firstChild;
    anchor.before(stack, move, fav);
    tabMenu.addEventListener("popupshowing", e => {
      if (e.target != tabMenu) {
        return;
      }
      const tab = TabContextMenu.contextTab;
      const here = JBSpaces.spaceOf(tab);
      const stacked = JBCanvas.active && tab && JBCanvas.columnOf(tab).length > 1;
      stack.hidden = !JBCanvas.active || !tab || tab.hidden || (!stacked && JBCanvas.columns().length < 2);
      stack.setAttribute("label", stacked ? "Take out of the stack" : "Stack with its neighbour");
      move.hidden = JBSpaces.privateWindow || !tab || tab.pinned || JBSpaces.list.length < 2;
      fav.hidden = !tab || !!tab.getAttribute("jb-fav") || JBSpaces.privateWindow;
      movePopup.replaceChildren(...JBSpaces.list.filter(space => space != here).map(space => {
        const mi = xul("menuitem");
        mi.className = "menuitem-iconic";
        mi.setAttribute("label", space.name);
        const icon = JBIcons.url(space.icon);
        if (icon) {
          mi.setAttribute("image", icon);
        }
        mi.addEventListener("command", () => JBSpaces.moveCard(tab, space));
        return mi;
      }));
    });
  },

  _openSpaceMenu(event, space, anchor = null) {
    event.preventDefault();
    if (JBSpaces.privateWindow || !space) {
      return;
    }
    this._menuSpace = space;
    const at = JBSpaces.list.indexOf(space);
    this._deleteItem.disabled = space.id == "home";
    this._leftItem.disabled = at <= 0;
    this._rightItem.disabled = at >= JBSpaces.list.length - 1;
    if (anchor) {
      this.menu.openPopup(anchor, "after_end", 0, 2, false, false, event);
    } else {
      this.menu.openPopupAtScreen(event.screenX, event.screenY, true, event);
    }
  },

  _openFavMenu(event, fav) {
    event.preventDefault();
    this._menuFav = fav;
    this.favMenu.openPopupAtScreen(event.screenX, event.screenY, true, event);
  },

  // ---------------------------------------------------------------- a space's panel: name, colour, symbol
  /** Edit a space (changes apply as you make them), or make a new one (``id`` null). */
  editSpace(id = null) {
    const existing = id && JBSpaces.byId(id);
    if (JBSpaces.privateWindow || (id && !existing)) {
      return;
    }
    const n = JBSpaces.list.length;
    const draft = existing ? { ...existing } : {
      name: "", color: JBSpaces.COLORS.find(c => !JBSpaces.list.some(s => s.color == c)) || JBSpaces.COLORS[n % 11],
      icon: JBIcons.NAMES.find(i => !JBSpaces.list.some(s => s.icon == i)) || "star",
    };
    if (!this.editor) {
      this.editor = document.createXULElement("panel");
      this.editor.id = "jb-space-editor";
      this.editor.setAttribute("type", "arrow");
      this.editor.setAttribute("orient", "vertical");
      document.getElementById("mainPopupSet").append(this.editor);
    }
    const change = changes => {
      Object.assign(draft, changes);
      if (existing) {
        JBSpaces.update(id, changes);
      }
      paint();
    };
    const create = () => {
      this.editor.hidePopup();
      if (!existing) {
        JBSpaces.create({ name: draft.name.trim() || undefined, icon: draft.icon, color: draft.color });
      }
    };
    const name = this.h("input", { class: "jb-editor-name", value: draft.name, placeholder: "Name", "aria-label": "Name",
      oninput: () => (draft.name = name.value),
      onchange: () => existing && name.value.trim() && change({ name: name.value.trim() }),
      onkeydown: e => {
        if (e.key == "Enter") {
          name.blur();
          create();
        }
      } });
    const colours = this.h("div", { class: "jb-editor-colours", role: "radiogroup", "aria-label": "Colour" },
      ...JBSpaces.COLORS.map(color => {
        const b = this.h("button", { class: "jb-editor-colour", role: "radio", "data-value": color, "aria-label": color,
                                     onclick: () => change({ color }) });
        b.style.setProperty("--swatch", color);
        return b;
      }));
    const icons = this.h("div", { class: "jb-editor-icons", role: "radiogroup", "aria-label": "Symbol" },
      ...JBIcons.NAMES.map(icon => this.h("button", { class: "jb-editor-icon", role: "radio", "data-value": icon, title: icon,
                                                      onclick: () => change({ icon }) },
                                          JBIcons.tile({ icon, color: draft.color }))));
    const paint = () => {
      for (const b of [...colours.children, ...icons.children]) {
        const on = b.dataset.value == draft.color || b.dataset.value == draft.icon;
        b.toggleAttribute("selected", on);
        b.setAttribute("aria-checked", on ? "true" : "false");
        b.querySelector(".jb-tile-icon")?.style.setProperty("--tile", draft.color);
      }
    };
    const actions = this.h("div", { class: "jb-editor-actions" },
      existing ? this.h("button", { class: "jb-button", onclick: () => {
        this.editor.hidePopup();
        openPreferences("paneJbrowser-spaces");
      } }, "Proxy…") : null,
      existing && existing.id != "home" ? this.h("button", { class: "jb-button", onclick: () => {
        this.editor.hidePopup();
        this.confirmDelete(existing);
      } }, "Delete…") : null,
      existing ? null : this.h("button", { class: "jb-button jb-primary", onclick: create }, "Create"));
    paint();
    this.editor.replaceChildren(this.h("div", { class: "jb-editor" }, name, colours, icons, actions));
    this.editor.addEventListener("popupshown", () => name.select(), { once: true });
    if (this.compact) {
      this.peek(true);
    }
    const anchor = this._spaceButtons.get(id) || this.addButton;
    this.editor.openPopup(anchor, "before_start", 0, 0, false, false);
  },

  // ---------------------------------------------------------------- the layout: the sidebar beside the ribbon
  /** Measure where the canvas starts and where the sidebar ends, for jbrowser.css. */
  _observeLayout() {
    this.browserBox = document.getElementById("browser");
    this.toolbox = document.getElementById("navigator-toolbox");
    const update = () => this._measure();
    const ro = new ResizeObserver(update);
    for (const el of [this.container, this.toolbox, this.browserBox]) {
      ro.observe(el);
    }
    new MutationObserver(update).observe(this.container, { attributes: true, attributeFilter: ["hidden"] });
    window.addEventListener("resize", update);
    window.addEventListener("fullscreen", () => setTimeout(update, 0));
    update();
  },

  _measure() {
    const root = document.documentElement;
    const split = !this.container.hidden && !this.compact;
    root.toggleAttribute("jb-split", split);
    // Where the canvas starts (the ribbon's height, with the bookmarks bar when it shows): the split sidebar rises
    // above it, the compact one slides in below it.
    const top = this.browserBox.getBoundingClientRect().top;
    if (this._top != top) {
      root.style.setProperty("--jb-browser-top", `${top}px`);
      this._top = top;
    }
    if (!split) {
      return;
    }
    // Where the ribbon starts: the sidebar's right edge, less the ribbon's own padding, so the first button lines
    // up with the canvas.
    const end = this.container.getBoundingClientRect().right + 4;
    if (this._end != end) {
      root.style.setProperty("--jb-sidebar-end", `${end}px`);
      this._end = end;
    }
  },

  // ---------------------------------------------------------------- compact mode
  get compact() {
    return Services.prefs.getBoolPref(this.COMPACT_PREF, false);
  },

  toggleCompact() {
    const on = !this.compact;
    Services.prefs.setBoolPref(this.COMPACT_PREF, on);
    if (on && !Services.prefs.getBoolPref("jbrowser.hint.compact", false)) {
      Services.prefs.setBoolPref("jbrowser.hint.compact", true); // said once
      JBToast.show("The sidebar is at the window's left edge", { label: "Show it", run: () => this.peek(true) });
    }
  },

  applyCompact() {
    const root = document.documentElement;
    root.toggleAttribute("jb-compact", this.compact);
    if (!this.compact) {
      root.removeAttribute("jb-peek");
    }
    this._measure();
  },

  _buildPeek() {
    const edge = this.h("div", { id: "jb-peek-edge" });
    edge.addEventListener("mouseenter", () => {
      clearTimeout(this._peekTimer);
      this._peekTimer = setTimeout(() => this.peek(true), 60);
    });
    edge.addEventListener("mouseleave", () => clearTimeout(this._peekTimer));
    document.documentElement.appendChild(edge);
    this.container.addEventListener("mouseleave", () => this._maybeEndPeek());
    this.container.addEventListener("mouseenter", () => clearTimeout(this._peekTimer));
    window.addEventListener("keydown", e => {
      if (e.key == "Escape" && document.documentElement.hasAttribute("jb-peek")) {
        this.peek(false);
      }
    });
    // The ribbon's sidebar button (shown in compact mode only) slides the sidebar in.
    window.addEventListener("command", e => {
      if (e.target.id == "sidebar-button" && this.compact) {
        e.stopPropagation();
        this.peek(!document.documentElement.hasAttribute("jb-peek"));
      }
    }, true);
  },

  peek(on) {
    if (!this.compact) {
      return;
    }
    clearTimeout(this._peekTimer);
    document.documentElement.toggleAttribute("jb-peek", on);
  },

  _maybeEndPeek() {
    clearTimeout(this._peekTimer);
    this._peekTimer = setTimeout(() => {
      // Not while the pointer is back, or a menu from the sidebar is open.
      const menuOpen = [this.menu, this.favMenu, this.editor, document.getElementById("tabContextMenu")]
        .some(m => m?.state == "open" || m?.state == "showing");
      if (!this.container.matches(":hover") && !menuOpen) {
        this.peek(false);
      } else if (menuOpen) {
        this._maybeEndPeek();
      }
    }, 380);
  },
};

window.addEventListener("load", () => setTimeout(() => {
  JBSidebar.init();
  JBCommands.add({ id: "sidebar.compact", label: "Compact mode", group: "JBrowser", keys: "Ctrl+B",
                   keywords: "hide show sidebar peek zen focus", run: () => JBSidebar.toggleCompact() });
}, 0), { once: true });
