/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// Memory saver. Cards out of sight already stop rendering (canvas.js); a card nobody has looked at for
// jbrowser.memorySaver.minutes (30 by default; 0 turns it off) also goes to sleep: its page is unloaded and
// comes back, at the same place, when you return to the card. Cards that play sound, are on screen, are the
// selected one or are favourites never sleep.

var JBMemory = {
  PREF: "jbrowser.memorySaver.minutes",
  CHECK_MS: 60 * 1000,

  init() {
    this._timer = setInterval(() => this.check(), this.CHECK_MS);
  },

  uninit() {
    clearInterval(this._timer);
  },

  canSleep(tab) {
    return !tab.selected && !tab.pinned && !tab.closing && !tab.hasAttribute("pending") &&
      !tab.hasAttribute("discarded") && !tab.soundPlaying && !tab.linkedBrowser.hasAttribute("pictureinpicture") &&
      !JBCanvas.keepsActive(tab.linkedBrowser) && tab.linkedPanel;
  },

  check() {
    const minutes = Services.prefs.getIntPref(this.PREF, 30);
    if (minutes <= 0) {
      return;
    }
    const cutoff = Date.now() - minutes * 60 * 1000;
    for (const tab of gBrowser.tabs) {
      if (tab.lastAccessed && tab.lastAccessed < cutoff && this.canSleep(tab)) {
        this.hibernate(tab);
      }
    }
  },

  hibernate(tab) {
    if (tab.selected) {
      JBToast.show("The card you're using can't sleep");
      return;
    }
    try {
      gBrowser.discardBrowser(tab);
    } catch (e) {
      console.error("JBrowser memory saver", e);
    }
  },
};

window.addEventListener("load", () => JBMemory.init(), { once: true });
window.addEventListener("unload", () => JBMemory.uninit(), { once: true });
