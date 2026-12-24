/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// The Lazy Toolbar: one box for addresses, searches, sums, open cards (in every space), favourites, bookmarks,
// history, recently closed cards, spaces and every JBrowser command (commands.js).
//   Ctrl+K   in the current card
//   Ctrl+T   "New card": a card is made when you choose where to go (Esc: no card), in the space whose icon is shown.
//            (Alt+Enter swaps the two.)
// Up/Down choose, Enter opens, Esc closes. Loaded the first time it's used (main.js).

var JBLazy = {
  HTML: "http://www.w3.org/1999/xhtml",
  MAX_PER_GROUP: 5,
  ICONS: {
    search: "chrome://global/skin/icons/search-glass.svg",
    address: "chrome://global/skin/icons/defaultFavicon.svg",
    page: "chrome://global/skin/icons/plus.svg",
    command: "chrome://global/skin/icons/arrow-right.svg",
    closed: "chrome://global/skin/icons/undo.svg",
    archive: "chrome://browser/skin/history.svg",
  },

  _el: null,
  mode: "current",
  results: [],
  index: 0,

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

  _siteIcon(url) {
    const holder = this.h("span", "jb-lazy-icon");
    holder.append(JBIcons.site(url));
    return holder;
  },

  _icon(src) {
    const holder = this.h("span", "jb-lazy-icon");
    if (src) {
      const img = this.h("img");
      img.src = src;
      img.alt = "";
      holder.append(img);
    }
    return holder;
  },

  _build() {
    const overlay = this.h("div", "jb-overlay");
    overlay.id = "jb-lazy";
    overlay.hidden = true;
    overlay._jbClose = () => this.close();
    overlay.addEventListener("mousedown", e => {
      if (e.target == overlay) {
        this.close();
      }
    });
    const panel = this.h("div", "jb-lazy-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Lazy Toolbar");
    const row = this.h("div", "jb-lazy-input-row");
    this.badge = this.h("span", "jb-lazy-badge");
    this.badge.style.display = "contents";
    this.input = this.h("input", "jb-lazy-input");
    this.input.type = "text";
    this.input.spellcheck = false;
    this.input.setAttribute("aria-autocomplete", "list");
    this.input.setAttribute("aria-controls", "jb-lazy-results");
    this.input.addEventListener("input", () => this._update());
    this.input.addEventListener("keydown", e => this._onKey(e));
    row.append(this.badge, this.input);
    this.list = this.h("div", "jb-lazy-results");
    this.list.id = "jb-lazy-results";
    this.list.setAttribute("role", "listbox");
    this.marker = this.h("div", "jb-lazy-marker");
    panel.append(row, this.list);
    overlay.append(panel);
    document.documentElement.appendChild(overlay);
    this._el = overlay;
  },

  open(mode = "current", text = "") {
    if (!this._el) {
      this._build();
    }
    this.mode = mode;
    const space = JBSpaces.active;
    this.badge.replaceChildren(mode == "new" && space ? JBIcons.tile(space)
                                                      : this._icon(mode == "archive" ? this.ICONS.archive : this.ICONS.search));
    this.input.placeholder = { new: "New card", archive: "Recently closed cards" }[mode] || "Search or go anywhere";
    this.input.setAttribute("aria-label", this.input.placeholder);
    this.input.value = text;
    JBOverlay.show(this._el);
    this.input.focus();
    this.input.select();
    this.results = [];
    this._update();
  },

  close() {
    if (this.isOpen) {
      this._serial = (this._serial || 0) + 1; // whatever is still being looked up is for nothing
      JBOverlay.hide(this._el);
      gBrowser.selectedBrowser.focus();
    }
  },

  get isOpen() {
    return JBOverlay.isOpen(this._el);
  },

  _onKey(event) {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[event.key];
    if (step && this.results.length) {
      event.preventDefault();
      const n = this.results.length;
      this.index = Math.abs(step) == 1 ? (this.index + step + n) % n : Math.max(0, Math.min(n - 1, this.index + step));
      this._highlight();
    } else if (event.key == "Escape") {
      event.preventDefault();
      this.close();
    } else if (event.key == "Enter") {
      event.preventDefault();
      this._choose(this.results[this.index], event.altKey);
    }
  },

  // ---------------------------------------------------------------- results
  async _update() {
    const query = this.input.value.trim();
    const q = query.toLowerCase();
    const serial = (this._serial = (this._serial || 0) + 1);
    if (this.mode == "archive") {
      this._render(this._closed(q, 200, null));
      return;
    }
    const results = [];
    if (query) {
      const sum = JBSums.evaluate(query);
      if (sum !== null) {
        const text = JBSums.format(sum);
        results.push({ kind: "sum", group: null, label: `= ${text}`, detail: "Copy", run: () => {
          Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(JBSums.plain(sum));
          JBToast.show("Copied");
        } });
      }
      results.push(this._goResult(query));
    } else if (this.mode == "new") {
      results.push({ kind: "page", group: null, label: "New card page", icon: this.ICONS.page,
                     run: () => (gBrowser.selectedTab = JBSpaces.newCard(JBSpaces.active)) });
    }
    if ((q || this.mode == "new") && !JBSpaces.privateWindow) {
      results.push(...this._favourites(q));
    }
    if (q || this.mode != "new") {
      results.push(...this._cards(q));
    }
    results.push(...this._spaces(q));
    if (q || this.mode != "new") {
      results.push(...this._commands(q));
    }
    if (!q || q.length >= 2) {
      results.push(...this._closed(q, q ? 3 : this.mode == "new" ? 4 : 2, "Recently closed"));
    }
    this._render(results);
    // Bookmarks and history (asynchronous): added when they arrive, if the query is still the same.
    if (q.length >= 2) {
      const places = await this._places(q);
      if (serial == this._serial && places.length) {
        const merged = [...this.results];
        const at = merged.findIndex(r => r.kind == "command" || r.kind == "closed");
        merged.splice(at < 0 ? merged.length : at, 0, ...places);
        this._render(merged, this.results[this.index]);
      }
    }
  },

  _host(url) {
    try {
      return new URL(url).host.replace(/^www\./, "");
    } catch (e) {
      return "";
    }
  },

  _favourites(q) {
    return JBFavourites.list
      .filter(f => !q || JBFavourites.label(f).toLowerCase().includes(q) || f.url.toLowerCase().includes(q))
      .slice(0, q ? 3 : 6)
      .map(fav => ({ kind: "favourite", group: "Favourites", label: JBFavourites.label(fav), detail: this._host(fav.url),
                     site: fav.url, url: fav.url, run: () => JBFavourites.open(fav) }));
  },

  /** Open cards, in every space; the ones used last come first. */
  _cards(q) {
    return gBrowser.tabs
      .filter(t => !t.closing && (q ? t.label.toLowerCase().includes(q) ||
                                      t.linkedBrowser.currentURI?.spec.toLowerCase().includes(q) : !t.selected))
      .sort((a, b) => b.lastAccessed - a.lastAccessed)
      .slice(0, q ? this.MAX_PER_GROUP : 4)
      .map(tab => {
        const space = JBSpaces.spaceOf(tab);
        return { kind: "card", group: "Open cards", label: tab.label,
                 detail: !space || space == JBSpaces.active ? this._host(tab.linkedBrowser.currentURI?.spec) : space.name,
                 url: tab.linkedBrowser.currentURI?.spec,
                 icon: tab.getAttribute("image") || this.ICONS.address, run: () => JBSpaces._goTo(tab) };
      });
  },

  _spaces(q) {
    if (JBSpaces.privateWindow) {
      return [];
    }
    return JBSpaces.list.filter(s => (!q || s.name.toLowerCase().includes(q)) && s != JBSpaces.active)
      .map(space => {
        const n = JBSpaces.tabsOf(space).length;
        return { kind: "space", group: "Spaces", label: space.name, detail: `${n} card${n == 1 ? "" : "s"}`, space,
                 run: () => JBSpaces.switchTo(space.id) };
      });
  },

  _commands(q) {
    const rank = c => {
      const label = c.label.toLowerCase();
      return label.startsWith(q) ? 0 : label.includes(q) ? 1
        : `${c.keywords || ""} ${c.group}`.toLowerCase().split(/\s+/).some(w => w.startsWith(q)) ? 2 : 3;
    };
    const commands = q ? JBCommands.all().map(c => [rank(c), c]).filter(([r]) => r < 3).sort((a, b) => a[0] - b[0]).map(p => p[1])
                       : JBCommands.all();
    return commands.slice(0, q ? this.MAX_PER_GROUP + 2 : 5)
      .map(command => ({ kind: "command", group: "Commands", label: command.label, detail: JBCommands.keyLabel(command.keys),
                         icon: this.ICONS.command, run: () => JBCommands.run(command.id) }));
  },

  /** Cards closed in this window, newest first, with how long ago. */
  _closed(q, limit, group) {
    const closed = SessionStore.getClosedTabDataForWindow(window) || [];
    const results = [];
    for (const [i, c] of closed.entries()) {
      const url = c.state?.entries?.[c.state.index - 1]?.url || "";
      if (results.length < limit && (!q || (c.title || "").toLowerCase().includes(q) || url.toLowerCase().includes(q))) {
        results.push({ kind: "closed", group, label: c.title || url || "Untitled", detail: this._ago(c.closedAt),
                       icon: c.image || this.ICONS.closed, run: () => SessionWindowUI.undoCloseTab(window, i) });
      }
    }
    if (!results.length && !group) {
      results.push({ kind: "none", group: null, label: q ? "Nothing found" : "Nothing closed yet", detail: "", run: () => {} });
    }
    return results;
  },

  /** What Enter does with the typed text: open the address, or search for it. */
  _goResult(text) {
    let url = null;
    // An address has a dot, a colon or a slash (example.com, localhost:8000, about:config, C:\file) and no
    // spaces; everything else - single words included - is a search with the default search engine.
    const looksLikeAddress = !/\s/.test(text) && (/[.:/\\]/.test(text) || text.toLowerCase() == "localhost");
    let isSearch = !looksLikeAddress;
    if (looksLikeAddress) {
      try {
        const info = Services.uriFixup.getFixupURIInfo(text, Ci.nsIURIFixup.FIXUP_FLAG_ALLOW_KEYWORD_LOOKUP);
        url = info.preferredURI?.spec;
        isSearch = !!info.keywordProviderName;
      } catch (e) {
        isSearch = true;
      }
    }
    let engine = "";
    if (isSearch) {
      try {
        url = this.search.defaultEngine.getSubmission(text).uri.spec;
        engine = this.search.defaultEngine.name;
      } catch (e) {
        url = null;
      }
    }
    return {
      kind: "go", group: null, label: text, detail: engine, icon: isSearch ? this.ICONS.search : this.ICONS.address,
      // A search keyword first ("wk comets": the keyword's site, as in JBrowser 2), else the address or search.
      run: async alt => this._open((isSearch && (await this._keywordURL(text))) || url, alt),
    };
  },

  get search() {
    return ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
  },

  /** "keyword words": the keyword's address with the words in it, or null. */
  async _keywordURL(text) {
    const [keyword, ...rest] = text.trim().split(/\s+/);
    try {
      const entry = await PlacesUtils.keywords.fetch(keyword.toLowerCase());
      if (entry) {
        return entry.url.href.replace("%s", encodeURIComponent(rest.join(" ")));
      }
    } catch (e) {}
    return null;
  },

  async _places(q) {
    const out = [];
    try {
      const bookmarks = await PlacesUtils.bookmarks.search(q);
      for (const b of bookmarks.filter(b => b.url).slice(0, 4)) {
        out.push({ kind: "bookmark", group: "Bookmarks", label: b.title || b.url.href, detail: this._host(b.url.href),
                   site: b.url.href, url: b.url.href, run: alt => this._open(b.url.href, alt) });
      }
      const db = await PlacesUtils.promiseDBConnection();
      const rows = await db.executeCached(
        `SELECT url, title FROM moz_places
         WHERE hidden = 0 AND last_visit_date NOTNULL AND (title LIKE :q ESCAPE '/' OR url LIKE :q ESCAPE '/')
         ORDER BY frecency DESC LIMIT 5`,
        { q: `%${q.replace(/[/%_]/g, "/$&")}%` });
      // Not what's listed already: an open card, a favourite, a bookmark.
      const seen = new Set([...this.results, ...out].map(r => r.url));
      for (const row of rows) {
        const url = row.getResultByName("url");
        const title = row.getResultByName("title") || url;
        if (!seen.has(url)) {
          out.push({ kind: "history", group: "History", label: title, detail: this._host(url), site: url,
                     run: alt => this._open(url, alt) });
        }
      }
    } catch (e) {
      console.error("JBrowser Lazy Toolbar: places", e);
    }
    return out;
  },

  /** Show ``results``; ``keep`` (one of them) stays the chosen one, else the first is. */
  _render(results, keep = null) {
    this.results = results;
    this.index = Math.max(0, results.indexOf(keep));
    const nodes = [this.marker];
    let group = undefined;
    results.forEach((r, i) => {
      if (r.group && r.group != group) {
        nodes.push(this.h("div", "jb-lazy-group", r.group));
      }
      group = r.group;
      const row = this.h("div", "jb-lazy-row");
      row.id = `jb-lazy-row-${i}`;
      row.setAttribute("role", "option");
      row.dataset.kind = r.kind;
      row.append(r.space ? JBIcons.tile(r.space) : r.site ? this._siteIcon(r.site) : this._icon(r.icon), this.h("span", "jb-lazy-label", r.label),
                 this.h("span", "jb-lazy-detail", r.detail || ""));
      row.addEventListener("mousemove", () => {
        const at = this.results.indexOf(r);
        if (this.index != at) {
          this.index = at;
          this._highlight(false);
        }
      });
      row.addEventListener("click", e => this._choose(r, e.altKey));
      r.node = row;
      nodes.push(row);
    });
    this.list.replaceChildren(...nodes);
    // The marker is where it should be from the start; it only slides between rows of one list.
    this.marker.style.transition = "none";
    this._highlight();
    this.marker.getBoundingClientRect();
    this.marker.style.removeProperty("transition");
  },

  _highlight(scroll = true) {
    this.results.forEach((r, i) => {
      r.node?.toggleAttribute("selected", i == this.index);
      r.node?.setAttribute("aria-selected", i == this.index ? "true" : "false");
    });
    const node = this.results[this.index]?.node;
    this.marker.hidden = !node;
    if (node) {
      this.marker.style.transform = `translateY(${node.offsetTop}px)`;
      this.input.setAttribute("aria-activedescendant", node.id);
      if (scroll) {
        // The first row: the top of the list, with whatever heads it.
        this.index ? node.scrollIntoView({ block: "nearest" }) : this.list.scrollTo(0, 0);
      }
    }
  },

  _choose(result, alt = false) {
    if (!result) {
      return;
    }
    this.close();
    result.run(alt);
  },

  _open(url, alt) {
    if (!url) {
      return;
    }
    const newCard = (this.mode == "new") != !!alt;
    if (newCard) {
      gBrowser.selectedTab = JBSpaces.newCard(JBSpaces.active, url);
    } else {
      openTrustedLinkIn(url, "current");
    }
  },

  _ago(time) {
    const minutes = Math.round((Date.now() - (time || Date.now())) / 60000);
    if (minutes < 1) {
      return "just now";
    }
    if (minutes < 60) {
      return `${minutes} min ago`;
    }
    const hours = Math.round(minutes / 60);
    return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
  },
};

/** Sums typed into the Lazy Toolbar: + - * / ^, brackets, and percentages ("80 + 15%", "20% of 45"). Worked out by a
 * small parser of its own, never run as code. */
var JBSums = {
  /** The answer, or null if ``text`` isn't a sum. */
  evaluate(text) {
    const s = text.toLowerCase().replace(/=\s*$/, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-")
      .replace(/\bx\b|(?<=\d)x(?=\d)/g, "*").replace(/%\s*of\b/g, "% *").replace(/(?<=\d),(?=\d{3}(\D|$))/g, "").trim();
    // Digits and operators only, with an operator between two things; not a date (24/12/2026), a phone number or an
    // address.
    if (!/^[\d\s.+\-*/^%()]+$/.test(s) || !/[\d)%]\s*[+\-*/^]\s*[-(\d.]/.test(s) || s.length > 200 ||
        /^\d{1,4}([-/.])\d{1,2}\1\d{1,4}$/.test(s) || /^\+?\d[\d\s]*(-[\d\s]+)+$/.test(s) && !/\s-\s/.test(s)) {
      return null;
    }
    const tokens = s.match(/\d+\.?\d*|\.\d+|[+\-*/^%()]/g) || [];
    if (tokens.join("") != s.replace(/\s+/g, "") || /\d\s+[\d.]/.test(s)) {
      return null;
    }
    let at = 0;
    const next = () => tokens[at];
    const fail = () => {
      throw new Error("not a sum");
    };
    // Each returns { v: value, pct: was it a percentage }.
    const atom = () => {
      const token = tokens[at++];
      let v;
      if (token == "(") {
        v = add().v;
        if (tokens[at++] != ")") {
          fail();
        }
      } else if (token == "-" || token == "+") {
        const inner = power();
        return { v: token == "-" ? -inner.v : inner.v, pct: inner.pct };
      } else if (/^[\d.]/.test(token || "")) {
        v = parseFloat(token);
      } else {
        fail();
      }
      let pct = false;
      while (next() == "%") {
        at++;
        v /= 100;
        pct = true;
      }
      return { v, pct };
    };
    const power = () => {
      const base = atom();
      if (next() != "^") {
        return base;
      }
      at++;
      return { v: base.v ** power().v, pct: false };
    };
    const multiply = () => {
      let left = power();
      while (next() == "*" || next() == "/") {
        const op = tokens[at++];
        const right = power();
        left = { v: op == "*" ? left.v * right.v : left.v / right.v, pct: false };
      }
      return left;
    };
    const add = () => {
      let left = multiply();
      while (next() == "+" || next() == "-") {
        const sign = tokens[at++] == "+" ? 1 : -1;
        const right = multiply();
        // "80 + 15%" is 80 and 15% of it.
        left = { v: left.v + sign * (right.pct && !left.pct ? left.v * right.v : right.v), pct: left.pct && right.pct };
      }
      return left;
    };
    try {
      const { v } = add();
      return at == tokens.length && Number.isFinite(v) ? v : null;
    } catch (e) {
      return null;
    }
  },

  /** Without the noise of binary fractions (0.1 + 0.2 is 0.3). */
  plain(value) {
    return String(Number(value.toPrecision(12)));
  },

  format(value) {
    const clean = Number(value.toPrecision(12));
    return Math.abs(clean) >= 1e15 || (clean && Math.abs(clean) < 1e-6) ? String(clean)
      : clean.toLocaleString(undefined, { maximumFractionDigits: 10 });
  },
};
