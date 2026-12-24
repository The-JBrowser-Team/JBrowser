/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// The JBrowser category in Settings (about:preferences#jbrowser), in sections that can be linked to
// (#jbrowser-spaces and so on):
//   look       the material (Acrylic, Mica, Solid), the tint and the accent
//   sidebar    the sidebar (full, narrow, compact), what "New card" opens, the canvas, the memory saver
//   spaces     each space: edit, delete, and its own proxy
//   privacy    uBlock Origin, secure DNS, Firefox's privacy settings
//   downloads  download protection and reading mode
//   scripts    user scripts and styles
//   import     everything from JBrowser 2
// Loaded by preferences.xhtml after Firefox's own settings scripts; settings.css makes all of Settings look like
// JBrowser.

var gJBrowserPane = {
  HTML: "http://www.w3.org/1999/xhtml",
  _built: false,
  _bindings: [],

  get win() {
    // The browser window this Settings page is open in (spaces, the sidebar and overlays live there).
    return window.browsingContext.topChromeWindow;
  },

  get global() {
    return ChromeUtils.importESModule("chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs");
  },

  get importer() {
    return ChromeUtils.importESModule("chrome://browser/content/jbrowser/JBImport.sys.mjs").JBImport;
  },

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
    el.append(...children.filter(c => c !== null && c !== undefined && c !== false));
    return el;
  },

  /** Before Firefox's own setup: the JBrowser entry at the top of the list of categories. */
  addCategory() {
    const nav = document.getElementById("categories");
    if (!nav || document.getElementById("category-jbrowser")) {
      return;
    }
    const button = document.createElementNS(this.HTML, "moz-page-nav-button");
    button.id = "category-jbrowser";
    button.setAttribute("view", "paneJbrowser");
    button.setAttribute("iconsrc", "chrome://branding/content/about-logo.svg");
    button.textContent = "JBrowser";
    nav.prepend(button);
    // Firefox's About page is about updates. (The version is on JBrowser's own page.)
    const about = document.getElementById("category-about-firefox");
    about?.setAttribute("iconsrc", "chrome://global/skin/icons/info.svg");
    if (!Services.prefs.getBoolPref("jbrowser.updates", false)) {
      about?.remove();
    }
    const help = document.getElementById("helpButton");
    help?.removeAttribute("support-page");
    help?.setAttribute("href", Services.prefs.getStringPref("app.feedback.baseURL", ""));
    register_module("paneJbrowser", this);
  },

  init() {
    if (this._built) {
      return;
    }
    this._built = true;
    const pane = this.h("div", { class: "jb-settings", "data-category": "paneJbrowser", hidden: true },
      this.h("div", { class: "jb-settings-head" },
        this.h("img", { src: "chrome://branding/content/about-logo.svg", alt: "" }),
        this.h("div", {},
          this.h("h1", {}, `JBrowser ${Services.prefs.getStringPref("jbrowser.version", "")}`),
          this.h("p", {}, `On Firefox ${Services.appinfo.platformVersion} (extended support)`)),
        this._update()),
      this._nav(),
      this._look(),
      this._sidebar(),
      this._spaces(),
      this._privacy(),
      this._downloads(),
      this._scripts(),
      this._import());
    document.getElementById("mainPrefPane").append(pane);
    this._watchSections();
    Services.prefs.addObserver("jbrowser.", this);
    Services.prefs.addObserver("reader.", this);
    Services.prefs.addObserver("network.trr.", this);
    Services.prefs.addObserver("browser.toolbars.bookmarks.visibility", this);
    Services.obs.addObserver(this, this.global.JBUserScripts.TOPIC);
    window.addEventListener("unload", () => {
      Services.prefs.removeObserver("jbrowser.", this);
      Services.prefs.removeObserver("reader.", this);
      Services.prefs.removeObserver("network.trr.", this);
      Services.prefs.removeObserver("browser.toolbars.bookmarks.visibility", this);
      Services.obs.removeObserver(this, this.global.JBUserScripts.TOPIC);
    }, { once: true });
  },

  observe(_subject, topic) {
    if (topic == this.global.JBUserScripts.TOPIC) {
      this._renderScripts();
    } else {
      this._refresh();
    }
  },

  /** The button beside the version: check for updates, or get the one there is. */
  _update() {
    const { JBUpdates } = this.global;
    const TEXT = { checking: "Checking\u2026", current: "Up to date", failed: "Couldn't check. Try again" };
    const button = this.h("button", { class: "jb-button jb-update-button", onclick: () => {
      if (JBUpdates.version) {
        this.win.openTrustedLinkIn(JBUpdates.PAGE, "tab");
      } else {
        JBUpdates.check();
      }
    } });
    const show = () => {
      button.textContent = JBUpdates.version ? `Update to ${JBUpdates.version}` : TEXT[JBUpdates.state] || "Check for updates";
      button.classList.toggle("jb-primary", !!JBUpdates.version);
      button.disabled = JBUpdates.state == "checking";
    };
    Services.obs.addObserver(show, JBUpdates.TOPIC);
    window.addEventListener("unload", () => Services.obs.removeObserver(show, JBUpdates.TOPIC), { once: true });
    show();
    return button;
  },

  /** Quick links to the sections. */
  _nav() {
    const links = [["look", "Look"], ["sidebar", "Cards"], ["spaces", "Spaces"], ["privacy", "Privacy"],
                   ["downloads", "Downloads"], ["scripts", "Scripts"], ["import", "Import"]];
    const buttons = new Map(links.map(([id, label]) => [id, this.h("button", {
      onclick: () => document.querySelector(`[data-subcategory="${id}"]`)?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }) }, label)]));
    // The section in view is the raised one.
    this._watchSections = () => {
      const inView = new Set();
      const observer = new IntersectionObserver(entries => {
        for (const e of entries) {
          e.isIntersecting ? inView.add(e.target.dataset.subcategory) : inView.delete(e.target.dataset.subcategory);
        }
        const first = links.find(([id]) => inView.has(id))?.[0];
        for (const [id, button] of buttons) {
          button.toggleAttribute("selected", id == first);
        }
      }, { rootMargin: "-190px 0px -45% 0px" }); // the band just under the tray
      for (const section of document.querySelectorAll(".jb-settings-card")) {
        observer.observe(section);
      }
    };
    return this.h("nav", { class: "jb-settings-nav" }, ...buttons.values());
  },

  // ---------------------------------------------------------------- helpers
  _section(id, title, description, ...rows) {
    return this.h("section", { class: "jb-settings-card", "data-subcategory": id },
      this.h("h2", {}, title),
      description ? this.h("p", { class: "jb-settings-desc" }, description) : null,
      ...rows);
  },

  _row(label, description, control) {
    return this.h("div", { class: "jb-settings-row" },
      this.h("div", { class: "jb-settings-label" },
        this.h("span", {}, label),
        description ? this.h("small", {}, description) : null),
      control);
  },

  _getPref(pref, type) {
    if (type == "int") {
      return String(Services.prefs.getIntPref(pref, 0));
    }
    if (type == "bool") {
      return String(Services.prefs.getBoolPref(pref, false));
    }
    return Services.prefs.getStringPref(pref, "");
  },

  _setPref(pref, type, value) {
    if (type == "int") {
      Services.prefs.setIntPref(pref, parseInt(value, 10));
    } else if (type == "bool") {
      Services.prefs.setBoolPref(pref, value == "true");
    } else {
      Services.prefs.setStringPref(pref, value);
    }
  },

  _select(pref, options, type = "int") {
    const select = this.h("select", { class: "jb-select", onchange: () => this._setPref(pref, type, select.value) },
      ...options.map(([value, label]) => this.h("option", { value: String(value) }, label)));
    this._bindings.push(() => {
      select.value = this._getPref(pref, type);
    });
    return select;
  },

  /** A select that isn't one pref: get() gives the current value, set(value) applies one. */
  _customSelect(options, get, set) {
    const select = this.h("select", { class: "jb-select", onchange: () => set(select.value) },
      ...options.map(([value, label]) => this.h("option", { value: String(value) }, label)));
    this._bindings.push(() => {
      select.value = String(get());
    });
    return select;
  },

  _toggle(pref) {
    const toggle = this.h("input", { type: "checkbox", class: "jb-switch", role: "switch",
      onchange: () => Services.prefs.setBoolPref(pref, toggle.checked) });
    this._bindings.push(() => {
      toggle.checked = Services.prefs.getBoolPref(pref, false);
    });
    return toggle;
  },

  /** Big choices with a picture, a name and a line (the materials, download protection). */
  _choices(pref, choices, fallback) {
    return this.h("div", { class: "jb-choices", role: "radiogroup" },
      ...choices.map(([value, name, text, picture]) => {
        const choice = this.h("button", { class: `jb-choice jb-choice-${value}`, role: "radio",
          onclick: () => Services.prefs.setStringPref(pref, value) },
          picture || null,
          this.h("strong", {}, name),
          text ? this.h("small", {}, text) : null);
        this._bindings.push(() => {
          const on = Services.prefs.getStringPref(pref, fallback) == value;
          choice.toggleAttribute("selected", on);
          choice.setAttribute("aria-checked", on ? "true" : "false");
        });
        return choice;
      }));
  },

  _refresh() {
    // The accent of the window this page is in.
    document.documentElement.style.setProperty("--jb-accent-base",
      Services.prefs.getStringPref("jbrowser.accent", "space") == "windows" ? "AccentColor" : this.win.JBSpaces?.active?.color || "#3d6df2");
    for (const bind of this._bindings) {
      try {
        bind();
      } catch (e) {}
    }
    this._renderSpaces();
  },

  // ---------------------------------------------------------------- look
  get materialsAvailable() {
    // Windows 11 version 22H2 (build 22621) or later draws Mica and Acrylic.
    try {
      return parseInt(Services.sysinfo.getProperty("build"), 10) >= 22621;
    } catch (e) {
      return false;
    }
  },

  _look() {
    const preview = kind => this.h("span", { class: `jb-material-preview ${kind}` });
    const materials = this._choices("jbrowser.material", [
      ["acrylic", "Acrylic", null, preview("acrylic")],
      ["mica", "Mica", null, preview("mica")],
      ["solid", "Solid", null, preview("solid")],
    ], "acrylic");
    materials.classList.add("jb-choices-3");
    const tints = this.h("div", { class: "jb-swatches", role: "radiogroup", "aria-label": "Tint" });
    const look = this.win.JBLook;
    for (const [key, name] of look.TINT_NAMES) {
      const swatch = this.h("button", { class: "jb-swatch", role: "radio", title: name,
        onclick: () => Services.prefs.setStringPref("jbrowser.tint", key) });
      if (key == "none") {
        swatch.classList.add("jb-swatch-none");
      } else {
        swatch.style.setProperty("--swatch", look.TINTS[key]);
      }
      this._bindings.push(() => {
        const on = Services.prefs.getStringPref("jbrowser.tint", "none") == key;
        swatch.toggleAttribute("selected", on);
        swatch.setAttribute("aria-checked", on ? "true" : "false");
      });
      tints.append(swatch);
    }
    return this._section("look", "Look",
      this.materialsAvailable ? null : "Acrylic and Mica need Windows 11, so this PC shows Solid.",
      materials,
      this._row("Tint", null, tints),
      this._row("Accent", null, this._select("jbrowser.accent", [["space", "The space's colour"], ["windows", "Windows' colour"]], "string")));
  },

  // ---------------------------------------------------------------- the sidebar and cards
  _sidebar() {
    const main = () => this.win.document.querySelector("sidebar-main");
    const layout = this._customSelect(
      [["full", "Full"], ["icons", "Narrow"], ["compact", "Hidden until you point at the edge"]],
      () => Services.prefs.getBoolPref("jbrowser.sidebar.compact", false) ? "compact"
            : main()?.hasAttribute("expanded") ? "full" : "icons",
      value => {
        Services.prefs.setBoolPref("jbrowser.sidebar.compact", value == "compact");
        const expanded = main()?.hasAttribute("expanded");
        if ((value == "full" && !expanded) || (value == "icons" && expanded)) {
          this.win.SidebarController.handleToolbarButtonClick().then(() => this._refresh());
        }
      });
    return this._section("sidebar", "Cards and sidebar", null,
      this._row("Sidebar", null, layout),
      this._row("New card opens", null,
                this._select("jbrowser.newCard.lazy", [["true", "The Lazy Toolbar"], ["false", "A page"]], "bool")),
      this._row("Cards side by side", null,
                this._toggle("jbrowser.canvas.enabled")),
      this._row("Overview under the cards", null,
                this._toggle("jbrowser.canvas.minimap")),
      this._row("Width of a new card", null,
                this._select("jbrowser.canvas.defaultWidth",
                             [[20, "20%"], [33, "33%"], [40, "40%"], [50, "50%"], [60, "60%"], [80, "80%"],
                              [100, "Full width"]])),
      this._row("Bookmarks bar", null,
                this._select("browser.toolbars.bookmarks.visibility",
                             [["always", "Always"], ["newtab", "On new cards"], ["never", "Never"]], "string")),
      this._row("Put unused cards to sleep", "Frees their memory until you come back.",
                this._select("jbrowser.memorySaver.minutes",
                             [[0, "Never"], [10, "After 10 minutes"], [20, "After 20 minutes"],
                              [30, "After 30 minutes"], [60, "After 1 hour"], [120, "After 2 hours"]])));
  },

  // ---------------------------------------------------------------- spaces
  _spaces() {
    this.spacesList = this.h("div", { class: "jb-spaces-settings" });
    return this._section("spaces", "Spaces",
      "Each has its own cookies and logins.",
      this.spacesList,
      this.h("div", { class: "jb-settings-actions" },
        this.h("button", { class: "jb-button", onclick: () => this.win.JBSpaces.newSpace() }, "New space"),
        this.h("button", { class: "jb-button", onclick: () => this.win.JBSpaces.newIncognito() },
               "New incognito window")));
  },

  _renderSpaces() {
    const spaces = this.win.JBSpaces;
    if (!this.spacesList || !spaces || this._editingProxy) {
      return;
    }
    const { describeProxy } = this.global;
    this.spacesList.replaceChildren(...spaces.list.map(space => {
      const n = spaces.tabsOf(space).length;
      const row = this.h("div", { class: "jb-space-setting" },
        this.win.JBIcons.tile(space, "", document),
        this.h("div", { class: "jb-space-title" },
          this.h("strong", {}, space.name),
          this.h("small", {}, [`${n} card${n == 1 ? "" : "s"}`, describeProxy(space.proxy)].filter(Boolean).join(", "))),
        this.h("button", { class: "jb-button jb-button-small", onclick: () => this._editProxy(row, space) }, "Proxy…"),
        this.h("button", { class: "jb-button jb-button-small", onclick: () => spaces.rename(space.id) }, "Edit…"),
        space.id == "home" ? null : this.h("button", { class: "jb-button jb-button-small jb-danger",
          onclick: () => {
            this.win.JBSidebar.confirmDelete(space);
            this._renderSpaces();
          } }, "Delete…"));
      return row;
    }));
  },

  /** The proxy of a space, edited under its row. The password goes to the password manager. */
  _editProxy(row, space) {
    row.parentNode.querySelector(".jb-proxy-editor")?.remove();
    const { normalizeProxy, JBProxies } = this.global;
    const p = normalizeProxy(space.proxy);
    const field = (label, input) => this.h("label", { class: "jb-field" }, this.h("span", {}, label), input);
    const mode = this.h("select", { class: "jb-select" },
      ...[["inherit", "Same as everywhere"], ["direct", "None"], ["system", "Windows'"],
          ["manual", "Its own"]].map(([v, l]) => this.h("option", { value: v }, l)));
    mode.value = p.mode;
    const type = this.h("select", { class: "jb-select" },
      ...[["http", "HTTP"], ["https", "HTTPS"], ["socks5", "SOCKS5"], ["socks4", "SOCKS4"]]
        .map(([v, l]) => this.h("option", { value: v }, l)));
    type.value = p.type;
    const host = this.h("input", { class: "jb-input", type: "text", value: p.host, placeholder: "proxy.example.com" });
    const port = this.h("input", { class: "jb-input jb-input-port", type: "number", value: String(p.port),
                                   min: "1", max: "65535" });
    const user = this.h("input", { class: "jb-input", type: "text", value: p.username, placeholder: "optional" });
    const pass = this.h("input", { class: "jb-input", type: "password", placeholder: p.username ? "unchanged" : "optional" });
    const manual = this.h("div", { class: "jb-proxy-manual" },
      field("Type", type), field("Server", host), field("Port", port), field("User name", user), field("Password", pass));
    const sync = () => (manual.hidden = mode.value != "manual");
    mode.addEventListener("change", sync);
    sync();
    const close = () => {
      this._editingProxy = false;
      editor.remove();
      this._renderSpaces();
    };
    const editor = this.h("div", { class: "jb-proxy-editor" },
      this.h("strong", {}, `Proxy for ${space.name}`),
      field("Connection", mode), manual,
      this.h("small", { class: "jb-settings-hint" },
             "If the proxy can't be reached, this space's pages don't load: they never go around it."),
      this.h("div", { class: "jb-settings-actions" },
        this.h("button", { class: "jb-button jb-primary", onclick: async () => {
          const proxy = { mode: mode.value, type: type.value, host: host.value.trim(),
                          port: parseInt(port.value, 10) || 8080, username: user.value.trim() };
          if (proxy.mode == "manual" && !proxy.host) {
            host.focus();
            return;
          }
          if (pass.value || (proxy.mode == "manual" && !proxy.username)) {
            await JBProxies.setPassword(proxy, pass.value);
          }
          this._editingProxy = false;
          this.win.JBSpaces.update(space.id, { proxy: proxy.mode == "inherit" ? undefined : proxy });
          close();
        } }, "Save"),
        this.h("button", { class: "jb-button", onclick: close }, "Cancel")));
    this._editingProxy = true;
    row.after(editor);
  },

  // ---------------------------------------------------------------- user scripts
  _scripts() {
    this.scriptsList = this.h("div", { class: "jb-scripts" });
    this.scriptEditor = this.h("div", { class: "jb-script-editor", hidden: true });
    const section = this._section("scripts", "User scripts and styles",
      "Your own code for the sites you choose. Only add code you trust.",
      this.scriptsList,
      this.scriptEditor,
      this.h("div", { class: "jb-settings-actions" },
        this.h("button", { class: "jb-button", onclick: () => this._editScript({ kind: "js" }) }, "New script"),
        this.h("button", { class: "jb-button", onclick: () => this._editScript({ kind: "css" }) }, "New style")));
    this._renderScripts();
    return section;
  },

  async _renderScripts() {
    const scripts = await this.global.JBUserScripts.list();
    const spaces = this.win.JBSpaces;
    const spaceNames = ids => ids.length ? ids.map(id => spaces?.byId(id)?.name || "a deleted space").join(", ")
                                         : "every space";
    if (!scripts.length) {
      this.scriptsList.replaceChildren(this.h("p", { class: "jb-empty" }, "None yet."));
      return;
    }
    this.scriptsList.replaceChildren(...scripts.map(s => {
      const toggle = this.h("input", { type: "checkbox", class: "jb-switch", role: "switch",
                                       "aria-label": `${s.name} on`,
        onchange: () => this.global.JBUserScripts.upsert({ ...s, enabled: toggle.checked }) });
      toggle.checked = s.enabled;
      return this.h("div", { class: "jb-script-row" },
        this.h("span", { class: `jb-script-kind ${s.kind}` }, s.kind == "css" ? "CSS" : "JS"),
        this.h("div", { class: "jb-script-title" },
          this.h("strong", {}, s.name),
          this.h("small", {}, `${s.matches.join(", ")} in ${spaceNames(s.spaces)}`)),
        toggle,
        this.h("button", { class: "jb-button jb-button-small", onclick: () => this._editScript(s) }, "Edit"));
    }));
  },

  _editScript(script) {
    const s = this.global.normalizeScript(script);
    const isNew = !script.id;
    const spaces = this.win.JBSpaces?.list || [];
    const field = (label, input, hint) => this.h("label", { class: "jb-field jb-field-block" },
      this.h("span", {}, label), input, hint ? this.h("small", {}, hint) : null);
    const name = this.h("input", { class: "jb-input", type: "text", value: isNew ? "" : s.name,
                                   placeholder: s.kind == "css" ? "Bigger text on news sites" : "Skip the intro" });
    const kind = this.h("select", { class: "jb-select" },
      this.h("option", { value: "js" }, "JavaScript"), this.h("option", { value: "css" }, "CSS"));
    kind.value = s.kind;
    const matches = this.h("textarea", { class: "jb-input", rows: "2" });
    matches.value = s.matches.join("\n");
    const runAt = this.h("select", { class: "jb-select" },
      this.h("option", { value: "start" }, "Before the page's own scripts"),
      this.h("option", { value: "ready" }, "When the page is ready"),
      this.h("option", { value: "idle" }, "When everything has loaded"));
    runAt.value = s.run_at;
    const allFrames = this.h("input", { type: "checkbox" });
    allFrames.checked = s.all_frames;
    const spaceBoxes = spaces.map(space => {
      const box = this.h("input", { type: "checkbox", value: space.id });
      box.checked = s.spaces.includes(space.id);
      return this.h("label", { class: "jb-check" }, box, ` ${space.name}`);
    });
    const code = this.h("textarea", { class: "jb-input jb-code", rows: "12", spellcheck: "false" });
    code.value = s.code;
    const close = () => {
      this.scriptEditor.hidden = true;
      this.scriptEditor.replaceChildren();
    };
    this.scriptEditor.replaceChildren(
      this.h("h3", {}, isNew ? (s.kind == "css" ? "New style" : "New script") : `Edit “${s.name}”`),
      this.h("div", { class: "jb-field-grid" }, field("Name", name), field("Language", kind), field("Runs", runAt)),
      field("Sites", matches, "One per line: example.com, https://example.com/news/*, or * for every site."),
      this.h("div", { class: "jb-field jb-field-block" },
        this.h("span", {}, "Spaces"),
        this.h("div", { class: "jb-checks" }, ...spaceBoxes),
        this.h("small", {}, "None ticked: every space.")),
      this.h("label", { class: "jb-check" }, allFrames, " Also in frames inside pages"),
      field("Code", code),
      this.h("div", { class: "jb-settings-actions" },
        this.h("button", { class: "jb-button jb-primary", onclick: async () => {
          await this.global.JBUserScripts.upsert({
            ...s,
            name: name.value.trim() || (kind.value == "css" ? "Untitled style" : "Untitled script"),
            kind: kind.value,
            matches: matches.value.split("\n").map(m => m.trim()).filter(Boolean),
            run_at: runAt.value,
            all_frames: allFrames.checked,
            spaces: spaceBoxes.map(l => l.firstChild).filter(b => b.checked).map(b => b.value),
            code: code.value,
          });
          close();
        } }, "Save"),
        this.h("button", { class: "jb-button", onclick: close }, "Cancel"),
        isNew ? null : this.h("button", { class: "jb-button jb-danger", onclick: async () => {
          if (Services.prompt.confirm(window, "Delete", `Delete “${s.name}”?`)) {
            await this.global.JBUserScripts.remove(s.id);
            close();
          }
        } }, "Delete")));
    this.scriptEditor.hidden = false;
    name.focus();
    this.scriptEditor.scrollIntoView({ block: "nearest", behavior: "smooth" });
  },

  // ---------------------------------------------------------------- downloads and reading
  _downloads() {
    const protection = this._choices("jbrowser.downloads.protection", [
      ["standard", "Ask", "Programs, and files from sites without HTTPS, wait for your OK."],
      ["strict", "Block", "Those files are deleted."],
      ["off", "Off", "Everything downloads."],
    ], "standard");
    protection.classList.add("jb-choices-3");
    return this._section("downloads", "Downloads and reading", null,
      this.h("h3", { class: "jb-subhead" }, "Risky downloads"),
      protection,
      this._row("Reading mode (F9) colours", null,
                this._select("reader.color_scheme",
                             [["auto", "Same as Windows"], ["light", "Light"], ["sepia", "Sepia"],
                              ["dark", "Dark"], ["gray", "Grey"], ["contrast", "High contrast"]], "string")),
      this._row("Reading mode font", null,
                this._select("reader.font_type",
                             [["serif", "Serif"], ["sans-serif", "Sans serif"], ["monospace", "Monospace"]], "string")),
      this._row("Download folder", null,
                this.h("button", { class: "jb-button", onclick: () => gotoPref("paneGeneral") }, "Change…")));
  },

  // ---------------------------------------------------------------- privacy
  _privacy() {
    const openUBlock = () => {
      const policy = WebExtensionPolicy.getByID("uBlock0@raymondhill.net");
      if (policy) {
        this.win.switchToTabHavingURI(policy.getURL("dashboard.html"), true);
      } else {
        this.win.BrowserAddonUI.openAddonsMgr("addons://list/extension");
      }
    };
    const DNS = { quad9: "https://dns.quad9.net/dns-query", cloudflare: "https://mozilla.cloudflare-dns.com/dns-query" };
    const dns = this._customSelect(
      [["quad9", "Quad9, blocks dangerous sites"], ["cloudflare", "Cloudflare"], ["off", "Off"]],
      () => {
        const mode = Services.prefs.getIntPref("network.trr.mode", 0);
        if (mode != 2 && mode != 3) {
          return "off";
        }
        return Services.prefs.getStringPref("network.trr.uri", "").includes("cloudflare") ? "cloudflare" : "quad9";
      },
      value => {
        if (value == "off") {
          Services.prefs.setIntPref("network.trr.mode", 5);
          return;
        }
        Services.prefs.setStringPref("network.trr.uri", DNS[value]);
        Services.prefs.setStringPref("network.trr.custom_uri", DNS[value]);
        Services.prefs.setIntPref("network.trr.mode", 2);
      });
    return this._section("privacy", "Privacy", null,
      this._row("Ad blocking", "By uBlock Origin", this.h("button", { class: "jb-button", onclick: openUBlock }, "Filters…")),
      this._row("Secure DNS", "Encrypts the lookup of site names", dns),
      this._row("Look for updates", "Asks GitHub once a day", this._toggle("jbrowser.updates.check")),
      this._row("Tracking, cookies and permissions", null,
                this.h("button", { class: "jb-button", onclick: () => gotoPref("panePrivacy") }, "Open…")));
  },

  // ---------------------------------------------------------------- import from JBrowser 2
  _import() {
    this.importStatus = this.h("p", { class: "jb-settings-desc" }, "Looking for JBrowser 2…");
    this.importItems = this.h("div", { class: "jb-checks jb-import-items" });
    this.importResults = this.h("ul", { class: "jb-import-results" });
    this.importButton = this.h("button", { class: "jb-button jb-primary", disabled: true,
                                           onclick: () => this._runImport() }, "Import");
    const section = this._section("import", "Import from JBrowser 2",
      null,
      this.importStatus,
      this.importItems,
      this.h("div", { class: "jb-settings-actions" },
        this.importButton,
        this.h("button", { class: "jb-button", onclick: () => this._chooseImportFolder() }, "Choose a folder…"),
        this.h("button", { class: "jb-button", onclick: () => {
          try {
            this.win.MigrationUtils.showMigrationWizard(this.win, {});
          } catch (e) {
            gotoPref("paneGeneral");
          }
        } }, "From another browser…")),
      this.importResults);
    this._inspectImport(this.importer.defaultFolder());
    return section;
  },

  async _inspectImport(folder) {
    this._importFolder = folder;
    const info = await this.importer.inspect(folder);
    if (!info.found) {
      this.importStatus.textContent = "JBrowser 2 wasn't found on this PC. If it was portable, choose its folder.";
      this.importItems.replaceChildren();
      this.importButton.disabled = true;
      return;
    }
    const when = info.saved ? `, last used ${info.saved.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}` : "";
    this.importStatus.textContent = `${folder}${when}`;
    const describe = (item, n) => {
      if (n === "yes") {
        return "";
      }
      if (n === "locked") {
        return " (needs your master password)";
      }
      return ` (${n})`;
    };
    this.importItems.replaceChildren(...this.importer.ITEMS.map(item => {
      const n = info.counts[item] ?? 0;
      const box = this.h("input", { type: "checkbox", value: item });
      box.checked = !!n;
      box.disabled = !n;
      return this.h("label", { class: "jb-check" }, box, ` ${this.importer.LABELS[item]}${n ? describe(item, n) : " (none)"}`);
    }));
    this.importButton.disabled = false;
  },

  _chooseImportFolder() {
    const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
    picker.init(window.browsingContext, "JBrowser 2's data folder", Ci.nsIFilePicker.modeGetFolder);
    picker.open(result => {
      if (result == Ci.nsIFilePicker.returnOK) {
        this._inspectImport(picker.file.path);
      }
    });
  },

  async _runImport() {
    const items = [...this.importItems.querySelectorAll("input:checked")].map(b => b.value);
    if (!items.length) {
      return;
    }
    this.importButton.disabled = true;
    this.importButton.textContent = "Importing…";
    this.importResults.replaceChildren();
    try {
      const results = await this.importer.run(this._importFolder, {
        items,
        window: this.win,
        askPassword: () => {
          const value = { value: "" };
          const ok = Services.prompt.promptPassword(window, "JBrowser 2's passwords",
            "Master password:", value, null, {});
          if (ok && value.value) {
            this.importButton.textContent = "Unlocking the passwords…";
          }
          return ok ? value.value : null;
        },
      });
      this.importResults.replaceChildren(...results.map(r => this.h("li", { class: r.ok ? "ok" : "failed" },
        this.h("strong", {}, r.label), `: ${r.text}`)));
    } catch (e) {
      this.importResults.replaceChildren(this.h("li", { class: "failed" }, String(e.message || e)));
    } finally {
      this.importButton.disabled = false;
      this.importButton.textContent = "Import";
    }
  },
};

// Before Firefox's own setup (window capture listeners run before the document's), so #jbrowser works too.
window.addEventListener("DOMContentLoaded", () => {
  gJBrowserPane.addCategory();
  // Firefox's promotional pictures (its fox, mostly): the promotions keep their text and buttons, without them.
  const strip = root => {
    for (const promo of root.querySelectorAll("moz-promo[imagesrc]")) {
      promo.removeAttribute("imagesrc");
    }
  };
  strip(document);
  new MutationObserver(records => {
    for (const r of records) {
      if (r.target.matches?.("moz-promo[imagesrc]")) {
        r.target.removeAttribute("imagesrc");
      } else if (r.addedNodes.length) {
        strip(r.target);
      }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributeFilter: ["imagesrc"] });
}, { capture: true, once: true });
document.addEventListener("paneshown", e => {
  if (e.detail.category == "paneJbrowser") {
    gJBrowserPane._refresh();
  }
});
