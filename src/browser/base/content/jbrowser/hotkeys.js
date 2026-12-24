/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// The shortcut sheet (Ctrl+/): JBrowser's shortcuts, from the command registry (commands.js), and the most useful of
// Firefox's own. Families of shortcuts (Alt+1 ... Alt+0) take one line. Loaded the first time it's used (main.js).

var JBHotkeys = {
  HTML: "http://www.w3.org/1999/xhtml",
  // Commands shown as one line: [group, label, keys, which commands].
  FAMILIES: [
    ["Canvas", "Card width, 10% to full", "Alt+1 … Alt+0", /^card\.width\./],
    ["Canvas", "Go to the card beside", "Ctrl+Alt+Arrows", /^canvas\.focus\./],
    ["Canvas", "Move card", "Ctrl+Alt+Shift+Arrows", /^canvas\.move\./],
    ["Spaces", "Go to a space", "Ctrl+Shift+1 … 9", /^space\.go\./],
  ],
  FIREFOX: [
    ["Browsing", [["Back / Forward", "Alt+← / Alt+→"], ["Reload", "Ctrl+R"], ["Address bar", "Ctrl+L"],
                  ["Find in page", "Ctrl+F"], ["Zoom", "Ctrl+= / Ctrl+-"], ["Next card", "Ctrl+Tab"],
                  ["Reopen closed card", "Ctrl+Shift+T"], ["History", "Ctrl+H"], ["Downloads", "Ctrl+J"],
                  ["Bookmark", "Ctrl+D"], ["Developer tools", "F12"]]],
    ["Lazy Toolbar", [["Choose", "↑ / ↓"], ["Open", "Enter"], ["In a new card, or this one", "Alt+Enter"], ["Close", "Esc"]]],
  ],
  _el: null,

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

  get isOpen() {
    return JBOverlay.isOpen(this._el);
  },

  toggle() {
    this.isOpen ? this.close() : this.open();
  },

  /** "Ctrl+Shift+K" as key caps; "A / B" (with spaces) is "A or B", and … stands for a range. */
  keys(text) {
    const k = this.h("span", "jb-keys");
    text.split(/(\s+\/\s+|\s+…\s+)/).forEach((part, n) => {
      if (n % 2) {
        k.append(part.includes("…") ? " … " : " / ");
        return;
      }
      for (const key of part.split(/\+(?=.)/)) {
        k.append(this.h("kbd", null, JBCommands.keyLabel(key.trim())));
      }
    });
    return k;
  },

  open() {
    if (!this._el) {
      const overlay = this.h("div", "jb-overlay");
      overlay.id = "jb-hotkeys";
      overlay.tabIndex = -1;
      overlay._jbClose = () => this.close();
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-label", "Shortcuts");
      overlay.addEventListener("mousedown", e => {
        if (e.target == overlay) {
          this.close();
        }
      });
      overlay.addEventListener("keydown", e => {
        if (e.key == "Escape") {
          e.preventDefault();
          this.close();
        }
      });
      this.panel = this.h("div", "jb-hotkeys-panel");
      overlay.append(this.panel);
      document.documentElement.appendChild(overlay);
      this._el = overlay;
    }
    const groups = new Map();
    const put = (group, label, keys) => {
      if (!groups.has(group)) {
        groups.set(group, []);
      }
      groups.get(group).push([label, keys]);
    };
    for (const c of JBCommands.all().filter(c => c.keys && !this.FAMILIES.some(f => f[3].test(c.id)))) {
      put(c.group, c.label.replace(/…$/, ""), c.keys);
    }
    for (const [group, label, keys] of this.FAMILIES) {
      put(group, label, keys);
    }
    const grid = this.h("div", "jb-hotkeys-grid");
    for (const [group, items] of [...groups.entries(), ...this.FIREFOX]) {
      const section = this.h("section");
      section.append(this.h("h3", null, group));
      for (const [label, keys] of items) {
        const row = this.h("div", "jb-hotkey");
        row.append(this.h("span", "jb-hotkey-label", label), this.keys(keys));
        section.append(row);
      }
      grid.append(section);
    }
    this.panel.replaceChildren(this.h("h2", "jb-hotkeys-title", "Shortcuts"), grid);
    JBOverlay.show(this._el);
    this._el.focus();
  },

  close() {
    if (this.isOpen) {
      JBOverlay.hide(this._el);
      gBrowser.selectedBrowser.focus();
    }
  },
};
