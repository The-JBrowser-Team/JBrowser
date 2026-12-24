/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// JBrowser's first-run setup, once per profile (each step remembers that it's done):
//   - strict tracking protection. Firefox only applies a protection level chosen in the profile (as Settings
//     does), not one set as a default, so JBrowser chooses it here;
//   - uBlock Origin, which Firefox installs from distribution\extensions: allowed in private windows too (Firefox
//     asks people to allow that per extension), with its button next to the address bar, where JBrowser 2 had
//     its shield.
// People can change all of it afterwards in Settings and Add-ons and themes.

var JBFirstRun = {
  UBLOCK: "uBlock0@raymondhill.net",

  init() {
    this._once("jbrowser.firstrun.protection", () => {
      Services.prefs.setStringPref("browser.contentblocking.category", "strict");
      return true;
    });
    this._once("jbrowser.firstrun.ublock", () => this._setUpUBlock());
    this._once("jbrowser.firstrun.toolbar", () => this._setUpToolbar());
    // JBrowser 3's first builds painted their own glass ("frosted"); Windows' Acrylic replaces it.
    this._once("jbrowser.firstrun.material", () => {
      if (Services.prefs.getStringPref("jbrowser.material", "acrylic") == "frosted") {
        Services.prefs.setStringPref("jbrowser.material", "acrylic");
      }
      return true;
    });
  },

  /**
   * JBrowser's ribbon: the sidebar button (shown in compact mode only), back, forward, reload, the address pill,
   * then downloads, uBlock Origin and extensions. (With vertical tabs on from a new profile's start, Firefox saves its toolbar in reverse
   * order and drops reload; this puts it right once, and Firefox keeps it from then on.)
   */
  _setUpToolbar() {
    const NAV = CustomizableUI.AREA_NAVBAR;
    const wanted = ["sidebar-button", "back-button", "forward-button", "stop-reload-button", "vertical-spacer",
                    "urlbar-container", "downloads-button", "ublock0_raymondhill_net-browser-action",
                    "unified-extensions-button", "reset-pbm-toolbar-button"];
    const unwanted = ["firefox-view-button", "alltabs-button", "fxa-toolbar-menu-button", "home-button"];
    CustomizableUI.beginBatchUpdate();
    try {
      for (const id of unwanted) {
        if (CustomizableUI.getPlacementOfWidget(id)?.area == NAV) {
          CustomizableUI.removeWidgetFromArea(id);
        }
      }
      let position = 0;
      for (const id of wanted) {
        const placement = CustomizableUI.getPlacementOfWidget(id);
        if (placement?.area == NAV) {
          CustomizableUI.moveWidgetWithinArea(id, position++);
        } else if (!placement && CustomizableUI.getWidget(id)?.provider) {
          CustomizableUI.addWidgetToArea(id, NAV, position++);
        }
      }
    } finally {
      CustomizableUI.endBatchUpdate();
    }
    return true;
  },

  /** Run ``step`` unless ``pref`` says it's done; it's done when ``step`` returns (or resolves to) true. */
  async _once(pref, step) {
    if (Services.prefs.getBoolPref(pref, false)) {
      return;
    }
    try {
      if (await step()) {
        Services.prefs.setBoolPref(pref, true);
      }
    } catch (e) {
      console.error(`JBrowser first run: ${pref}`, e);
    }
  },

  async _setUpUBlock() {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const addon = await AddonManager.getAddonByID(this.UBLOCK);
    if (!addon) {
      return false; // not installed yet: try again next time
    }
    const { ExtensionPermissions } = ChromeUtils.importESModule(
      "resource://gre/modules/ExtensionPermissions.sys.mjs"
    );
    const PRIVATE = "internal:privateBrowsingAllowed";
    const current = await ExtensionPermissions.get(this.UBLOCK);
    if (!current.permissions.includes(PRIVATE)) {
      await ExtensionPermissions.add(this.UBLOCK, { permissions: [PRIVATE], origins: [] });
      if (addon.isActive) {
        await addon.reload();
      }
    }
    const widget = "ublock0_raymondhill_net-browser-action";
    if (CustomizableUI.getPlacementOfWidget(widget)?.area != CustomizableUI.AREA_NAVBAR) {
      // Just before the extensions button.
      const placements = CustomizableUI.getWidgetIdsInArea(CustomizableUI.AREA_NAVBAR);
      const at = placements.indexOf("unified-extensions-button");
      CustomizableUI.addWidgetToArea(widget, CustomizableUI.AREA_NAVBAR, at < 0 ? undefined : at);
    }
    return true;
  },
};

window.addEventListener("load", () => setTimeout(() => JBFirstRun.init(), 1500), { once: true });
