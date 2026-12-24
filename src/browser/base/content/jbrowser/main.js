/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// JBrowser's part of every browser window, loaded by browser-main.js after Firefox's own window scripts.
//   look.js        the material (Windows' Acrylic or Mica, or Solid), tints, the accent (with jbrowser.css)
//   icons.js       the symbols of spaces
//   commands.js    every command, its shortcut and keywords; the keyboard shortcuts; toasts; overlays
//   canvas.js      the canvas: cards side by side and in stacks; card headers, moving and resizing
//   spaces.js      spaces (each a Firefox container), switching, moving cards, new cards
//   favourites.js  the sidebar's favourites, the same in every space
//   sidebar.js     the sidebar: header, favourites, the space, the cards, the spaces at the bottom; compact mode
//   memory.js      the memory saver
//   firstrun.js    once per profile: strict tracking protection, uBlock Origin, the ribbon
// Loaded when they're first used, so a window opens without them:
//   lazy.js        the Lazy Toolbar (Ctrl+K; Ctrl+T for a new card)
//   gallery.js     the Gallery (Ctrl+Shift+G)
//   hotkeys.js     the shortcut sheet (Ctrl+/)
//   welcome.js     the welcome on a new profile (with the import from JBrowser 2)
// JBrowserGlobal.sys.mjs (once per session, not per window): per-space proxies, download protection, user scripts,
// the new card page. content.css (registered below) gives Firefox's own pages JBrowser's colours.
try {
  ChromeUtils.importESModule("chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs").JBrowserGlobal.init();
} catch (e) {
  console.error("JBrowser: JBrowserGlobal.sys.mjs", e);
}

// JBrowser's colours for Firefox's own pages (content.css): registered once, for the whole session.
try {
  const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
  const sheet = Services.io.newURI("chrome://browser/content/jbrowser/content.css");
  if (!sss.sheetRegistered(sheet, sss.USER_SHEET)) {
    sss.loadAndRegisterSheet(sheet, sss.USER_SHEET);
  }
} catch (e) {
  console.error("JBrowser: content.css", e);
}

for (const [name, file] of [["JBLazy", "lazy"], ["JBGallery", "gallery"], ["JBHotkeys", "hotkeys"], ["JBWelcome", "welcome"]]) {
  XPCOMUtils.defineLazyScriptGetter(window, name, `chrome://browser/content/jbrowser/${file}.js`);
}

for (const name of ["look", "icons", "commands", "canvas", "spaces", "favourites", "sidebar", "memory", "firstrun"]) {
  try {
    Services.scriptloader.loadSubScript(`chrome://browser/content/jbrowser/${name}.js`, this);
  } catch (e) {
    console.error(`JBrowser: ${name}.js`, e);
  }
}

// A new profile's first window: the welcome.
window.addEventListener("load", () => {
  if (!Services.prefs.getBoolPref("jbrowser.welcome.done", false) && !PrivateBrowsingUtils.isWindowPrivate(window)) {
    setTimeout(() => JBWelcome.show(), 900);
  }
}, { once: true });
