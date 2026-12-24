/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// The welcome, on a new profile's first window (once; pref jbrowser.welcome.done): the look (applied live), the four
// things worth knowing, and what to bring along from another browser. Loaded when it's needed (main.js).

var JBWelcome = {
  DONE: "jbrowser.welcome.done",
  HTML: "http://www.w3.org/1999/xhtml",
  step: 0,

  h(tag, props = {}, ...children) {
    return JBSidebar.h(tag, props, ...children);
  },

  show() {
    this.step = 0;
    if (!this._el) {
      this._el = this.h("div", { class: "jb-overlay", id: "jb-welcome", role: "dialog",
                                 "aria-label": "Welcome to JBrowser" });
      this._el._jbClose = () => this.finish();
      this.panel = this.h("div", { class: "jb-welcome-panel" });
      this._el.append(this.panel);
      this._el.addEventListener("keydown", e => {
        if (e.key == "Escape") {
          this.finish();
        }
      });
      document.documentElement.appendChild(this._el);
    }
    JBOverlay.show(this._el);
    this.render();
  },

  finish() {
    Services.prefs.setBoolPref(this.DONE, true);
    if (this._el) {
      JBOverlay.hide(this._el);
    }
    gBrowser.selectedBrowser.focus();
  },

  STEPS: ["_intro", "_look", "_tour", "_bring"],

  render(from = null) {
    const last = this.step == this.STEPS.length - 1;
    const dots = this.h("div", { class: "jb-welcome-dots", "aria-hidden": "true" },
      ...this.STEPS.map((_, i) => this.h("span", { active: i == this.step })));
    const nav = this.h("div", { class: "jb-welcome-nav" },
      this.step ? this.h("button", { class: "jb-button", onclick: () => this.go(-1) }, "Back")
                : this.h("button", { class: "jb-button", onclick: () => this.finish() }, "Skip"),
      dots,
      this.h("button", { class: "jb-button jb-primary", onclick: () => (last ? this.finish() : this.go(1)) },
             last ? "Done" : "Next"));
    this.panel.replaceChildren(this.h("div", { class: "jb-welcome-body", from }, this[this.STEPS[this.step]]()), nav);
    this.panel.querySelector(".jb-primary").focus();
  },

  go(delta) {
    this.step = Math.max(0, Math.min(this.STEPS.length - 1, this.step + delta));
    this.render(delta > 0 ? "next" : "back");
  },

  _intro() {
    return this.h("div", { class: "jb-welcome-intro" },
      this.h("img", { src: "chrome://browser/content/jbrowser/welcome.png", alt: "" }),
      this.h("h1", {}, "Welcome to JBrowser"),
      this.h("p", {}, "Your pages, side by side."));
  },

  _look() {
    const choice = (value, name) => this.h("button", {
      class: "jb-welcome-choice", role: "radio", selected: JBLook.material == value,
      "aria-checked": JBLook.material == value ? "true" : "false",
      onclick: () => {
        Services.prefs.setStringPref("jbrowser.material", value);
        this.render();
      } }, this.h("span", { class: `jb-material-preview ${value}` }), name);
    const swatches = JBLook.TINT_NAMES.map(([key, name]) => {
      const s = this.h("button", { class: "jb-welcome-swatch", title: name, "aria-label": name,
        selected: Services.prefs.getStringPref("jbrowser.tint", "none") == key,
        onclick: () => {
          Services.prefs.setStringPref("jbrowser.tint", key);
          this.render();
        } });
      if (key != "none") {
        s.style.setProperty("--swatch", JBLook.TINTS[key]);
      }
      return s;
    });
    return this.h("div", {},
      this.h("h2", {}, "Choose your glass"),
      this.h("div", { class: "jb-welcome-choices", role: "radiogroup", "aria-label": "Material" },
        choice("acrylic", "Acrylic"), choice("mica", "Mica"), choice("solid", "Solid")),
      this.h("div", { class: "jb-welcome-swatches", role: "group", "aria-label": "Tint" }, ...swatches));
  },

  _tour() {
    const item = (icon, color, title, text, keys) => this.h("div", { class: "jb-welcome-item" },
      JBIcons.tile({ icon, color }),
      this.h("div", { class: "jb-welcome-text" }, this.h("strong", {}, title), this.h("p", {}, text)),
      this.h("span", { class: "jb-welcome-keys" }, JBHotkeys.keys(keys)));
    const c = JBSpaces.COLORS;
    return this.h("div", {},
      this.h("h2", {}, "Four things to know"),
      item("books", c[0], "Cards", "Pull an edge to resize. Drag a header to move or stack.", "Alt+5"),
      item("home", c[3], "Spaces", "Each has its own cards, cookies and logins.", "Alt+↓"),
      item("ideas", c[6], "Lazy Toolbar", "Go anywhere, find anything, do anything.", "Ctrl+K"),
      item("photo", c[8], "Gallery", "All your cards at a glance.", "Ctrl+Shift+G"));
  },

  _bring() {
    const other = this.h("button", { class: "jb-button", onclick: () => {
      try {
        MigrationUtils.showMigrationWizard(window, {});
      } catch (e) {
        openPreferences("paneGeneral");
      }
    } }, "From another browser…");
    const area = this.h("div", { class: "jb-welcome-import" }, other);
    // JBrowser 2 on this PC: bring everything over in one go.
    const { JBImport } = ChromeUtils.importESModule("chrome://browser/content/jbrowser/JBImport.sys.mjs");
    JBImport.inspect().then(info => {
      if (!info.found || !area.isConnected) {
        return;
      }
      const results = this.h("ul", { class: "jb-welcome-result" });
      const button = this.h("button", { class: "jb-button", onclick: async () => {
        button.disabled = true;
        button.textContent = "Importing…";
        const items = JBImport.ITEMS.filter(i => info.counts[i] && i != "settings");
        const done = await JBImport.run(info.folder, {
          items, window,
          askPassword: () => {
            const value = { value: "" };
            return Services.prompt.promptPassword(window, "JBrowser 2's passwords", "Master password:", value, null, {})
              ? value.value : null;
          },
        });
        button.textContent = "Imported";
        results.replaceChildren(...done.map(r => this.h("li", {}, `${r.ok ? "✓" : "✕"} ${r.label}: ${r.text}`)));
      } }, "Everything from JBrowser 2");
      area.prepend(button);
      area.after(results);
    });
    return this.h("div", {},
      this.h("h2", {}, "Bring your things"),
      this.h("p", {}, "Bookmarks, history and passwords. You can do this later in Settings."),
      area);
  },
};
