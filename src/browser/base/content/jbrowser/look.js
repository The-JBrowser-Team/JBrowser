/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// JBrowser's look (with jbrowser.css). The window's material:
//   Acrylic  Windows 11's Acrylic: whatever is behind the window, softly blurred (the default)
//   Mica     Windows 11's Mica: a quiet tint of the desktop wallpaper
//   Solid    one calm colour
// Acrylic and Mica are Windows' own materials, drawn by Windows through Firefox's support for them (the
// widget.windows.mica prefs, which this keeps in step with jbrowser.material). Where Windows has no materials
// (Windows 10) the window is Solid. A colour tint (jbrowser.tint) lays a little of a colour over the material.
// The accent (selected things, buttons, the address bar's focus) is the colour of the space you're in, or Windows'
// accent colour. Prefs: jbrowser.material (acrylic | mica | solid), jbrowser.tint (none | rose | ... | slate),
// jbrowser.accent (space | windows).

var JBLook = {
  PREFS: ["jbrowser.material", "jbrowser.tint", "jbrowser.accent"],
  MATERIALS: ["acrylic", "mica", "solid"],
  // Windows' backdrop types (widget.windows.mica.toplevel-backdrop): 1 Mica, 2 Acrylic.
  BACKDROP: { acrylic: 2, mica: 1 },
  // JBrowser 2's colour tints (ui/theme.py TINTS).
  TINTS: {
    rose: "#e8577a", coral: "#ff7a59", amber: "#f0a830", lime: "#98c950", mint: "#3ecf9b",
    teal: "#23b0ad", sky: "#3fa7f5", indigo: "#6c72ff", violet: "#a063ff", slate: "#7d8594",
  },
  TINT_NAMES: [["none", "No colour"], ["rose", "Rose"], ["coral", "Coral"], ["amber", "Amber"], ["lime", "Lime"],
               ["mint", "Mint"], ["teal", "Teal"], ["sky", "Sky"], ["indigo", "Indigo"], ["violet", "Violet"],
               ["slate", "Slate"]],

  init() {
    document.documentElement.setAttribute("jb-look", "true");
    this.apply();
    for (const pref of this.PREFS) {
      Services.prefs.addObserver(pref, this);
    }
  },

  uninit() {
    for (const pref of this.PREFS) {
      Services.prefs.removeObserver(pref, this);
    }
  },

  observe(_subject, topic) {
    if (topic == "nsPref:changed") {
      this.apply();
    }
  },

  get material() {
    const material = Services.prefs.getStringPref("jbrowser.material", "acrylic");
    // JBrowser 3's first builds called their painted glass "frosted": Acrylic is its successor.
    return this.MATERIALS.includes(material) ? material : "acrylic";
  },

  /** Is Windows drawing a material behind this window right now? (Windows 11, and not Solid.) */
  get materialShown() {
    return window.matchMedia("(-moz-windows-mica)").matches && this.material != "solid";
  },

  apply() {
    const root = document.documentElement;
    const material = this.material;
    root.setAttribute("jb-material", material);
    this._applyBackdrop(material);
    root.setAttribute("jb-accent", Services.prefs.getStringPref("jbrowser.accent", "space"));
    const tint = this.TINTS[Services.prefs.getStringPref("jbrowser.tint", "none")];
    if (tint) {
      root.style.setProperty("--jb-tint", tint);
      root.setAttribute("jb-tinted", "true");
    } else {
      root.style.removeProperty("--jb-tint");
      root.removeAttribute("jb-tinted");
    }
  },

  /** Ask Windows for the material (every JBrowser window shares it). */
  _applyBackdrop(material) {
    const on = material != "solid";
    if (Services.prefs.getBoolPref("widget.windows.mica", false) != on) {
      Services.prefs.setBoolPref("widget.windows.mica", on);
    }
    const type = this.BACKDROP[material];
    if (type && Services.prefs.getIntPref("widget.windows.mica.toplevel-backdrop", 0) != type) {
      Services.prefs.setIntPref("widget.windows.mica.toplevel-backdrop", type);
    }
  },

  /** The active space's colour (spaces.js), and whether the window is incognito (always black). */
  setSpace(color, incognito) {
    const root = document.documentElement;
    root.style.setProperty("--jb-space-color", color || "#3d6df2");
    root.toggleAttribute("jb-incognito", !!incognito);
  },
};

JBLook.init();      // straight away: the first frame already has the JBrowser look
window.addEventListener("unload", () => JBLook.uninit(), { once: true });
