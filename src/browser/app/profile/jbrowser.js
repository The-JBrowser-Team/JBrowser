/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

// JBrowser's default settings, on top of Firefox's. This file is included at the end of
// browser/app/profile/firefox.js, so every pref here overrides Firefox's default. People can still change any of
// them (in Settings or about:config); nothing is locked.

pref("jbrowser.version", "3.0.0");               // JBrowser's own version, shown in About and Settings
// Once a day JBrowser asks GitHub for its newest release, and shows a button if there is one (JBUpdates).
pref("jbrowser.updates.check", true);
pref("jbrowser.updates.url", "https://api.github.com/repos/The-JBrowser-Team/JBrowser/releases/latest");
// Firefox's own updater installs updates by itself. It needs JBrowser's signing key in the build and a feed on
// jbrowser.app; until both are there, it's off.
pref("jbrowser.updates", false);

// ------------------------------------------------------------------ the JBrowser layout and look
pref("jbrowser.canvas.enabled", true);           // cards side by side on the canvas (browser/base/content/jbrowser)
pref("jbrowser.canvas.defaultWidth", 50);        // a new card's width, in percent of the canvas
pref("jbrowser.canvas.minimap", true);           // the overview strip under the canvas
// The new card page (about:newcard, JBrowserGlobal.sys.mjs): its sites until there's a history, and sites taken off it.
pref("jbrowser.newcard.sites",
     "https://www.wikipedia.org/,https://www.youtube.com/,https://github.com/,https://www.openstreetmap.org/,https://jbrowser.app/");
pref("jbrowser.newcard.hidden", "[]");
pref("browser.startup.homepage", "about:newcard");
pref("browser.startup.homepage.abouthome_cache.enabled", false);
pref("browser.newtab.preload", false);
pref("jbrowser.material", "acrylic");            // acrylic | mica (Windows 11's own materials) | solid
// Windows' material behind the window (look.js keeps these in step with jbrowser.material): 2 Acrylic, 1 Mica.
pref("widget.windows.mica", true);
pref("widget.windows.mica.toplevel-backdrop", 2);
pref("jbrowser.accent", "space");                // the accent: the colour of the space you're in | windows
pref("jbrowser.tint", "none");                   // none | rose | coral | amber | lime | mint | teal | sky | indigo
                                                 // | violet | slate
pref("jbrowser.sidebar.compact", false);         // compact: the sidebar hides until you point at the left edge
pref("jbrowser.newCard.lazy", true);             // "New card" opens the Lazy Toolbar (false: a new card page)
pref("jbrowser.favourites", "[]");               // the sidebar's favourites (favourites.js)
pref("jbrowser.memorySaver.minutes", 30);        // cards unseen for this long go to sleep (0: never)
pref("jbrowser.downloads.protection", "standard");   // off | standard (keep or delete) | strict (deleted)
pref("jbrowser.import.folder", "");              // JBrowser 2's data folder to import from ("": %APPDATA%\JBrowser)
// Reading mode, as in JBrowser 2: a serif font, and the page's colours following JBrowser's dark or light.
pref("reader.font_type", "serif");
pref("reader.color_scheme", "auto");
// Spaces are Firefox containers (spaces.js): containers on, and Firefox's own container prompts off.
pref("privacy.userContext.enabled", true);
pref("privacy.userContext.ui.enabled", true);
// Spaces and stacks do what Firefox's tab groups do; a card dropped on another in the list mustn't make a group.
pref("browser.tabs.groups.enabled", false);
pref("browser.tabs.groups.smart.enabled", false);
pref("browser.tabs.dragDrop.createGroup.enabled", false);
pref("sidebar.revamp", true);                    // the sidebar on the left, with the cards in it
pref("sidebar.verticalTabs", true);
pref("sidebar.visibility", "always-show");
pref("sidebar.main.tools", "history,bookmarks");
pref("browser.toolbars.bookmarks.visibility", "newtab");   // the bookmarks bar on new cards (Settings changes it)
pref("browser.startup.page", 3);                 // reopen the cards from last time
pref("browser.tabs.warnOnClose", false);
pref("browser.aboutwelcome.enabled", false);     // JBrowser has its own welcome (welcome.js)
pref("browser.shell.checkDefaultBrowser", false);
pref("browser.startup.homepage_override.mstone", "ignore");   // no "what's new in Firefox" pages
pref("browser.ai.control.default", "blocked");
pref("browser.ml.chat.enabled", false);          // no AI chatbot in the sidebar
pref("sidebar.verticalTabs.dragToPinPromo.dismissed", true);   // Firefox's promo (with its fox) above the cards
pref("browser.tabs.firefox-view", false);        // Firefox View: Firefox's own page, not part of JBrowser

// ------------------------------------------------------------------ privacy
// Strict tracking protection (trackers, cross-site cookies, cryptominers and fingerprinters blocked everywhere,
// Firefox's fingerprinting protection, and link cleaning) is chosen on the first run: jbrowser/firstrun.js.
// "Resist fingerprinting" stays off: it changes the time zone, window sizes and more, and breaks too many sites.
pref("privacy.resistFingerprinting", false);
pref("privacy.resistFingerprinting.pbmode", false);
// Secure DNS with Quad9, falling back to the network's DNS if Quad9 can't be reached.
pref("network.trr.mode", 2);
pref("network.trr.uri", "https://dns.quad9.net/dns-query");
pref("network.trr.custom_uri", "https://dns.quad9.net/dns-query");
pref("doh-rollout.disable-heuristics", true);
// Ask sites not to sell or share data (Global Privacy Control).
pref("privacy.globalprivacycontrol.enabled", true);
pref("privacy.globalprivacycontrol.functionality.enabled", true);
// HTTPS first: try every site over HTTPS before HTTP.
pref("dom.security.https_first", true);

// ------------------------------------------------------------------ Mozilla's services: off
// Telemetry and studies (this build can't send telemetry anyway; these keep every switch off and every URL empty).
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("datareporting.usage.uploadEnabled", false);
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.archive.enabled", false);
pref("toolkit.telemetry.newProfilePing.enabled", false);
pref("toolkit.telemetry.shutdownPingSender.enabled", false);
pref("toolkit.telemetry.updatePing.enabled", false);
pref("toolkit.telemetry.bhrPing.enabled", false);
pref("toolkit.telemetry.firstShutdownPing.enabled", false);
pref("toolkit.telemetry.server", "data:,");
pref("toolkit.coverage.opt-out", true);
pref("app.shield.optoutstudies.enabled", false);
pref("app.normandy.enabled", false);
pref("app.normandy.api_url", "");
pref("browser.discovery.enabled", false);
pref("browser.tabs.crashReporting.sendReport", false);
// Sponsored and recommended content.
pref("extensions.pocket.enabled", false);
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
pref("browser.newtabpage.activity-stream.feeds.telemetry", false);
pref("browser.newtabpage.activity-stream.telemetry", false);
pref("browser.urlbar.quicksuggest.enabled", false);
pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
pref("extensions.htmlaboutaddons.recommendations.enabled", false);
pref("extensions.getAddons.showPane", false);
// Firefox's promotions and Mozilla's pages in menus and Settings.
pref("browser.vpn_promo.enabled", false);
pref("browser.promo.focus.enabled", false);
pref("browser.promo.pin.enabled", false);
pref("browser.preferences.moreFromMozilla", false);
pref("ui.new-webcompat-reporter.enabled", false);   // "Report broken site" sends reports to Mozilla
pref("extensions.webcompat-reporter.enabled", false);
// "Learn more" links explain Firefox's own features, so they go to Firefox's help articles.
pref("app.support.baseURL", "https://support.mozilla.org/1/firefox/%VERSION%/%OS%/%LOCALE%/");
pref("browser.settings-redesign.promo.dismissed", true);
pref("app.feedback.baseURL", "https://github.com/The-JBrowser-Team/JBrowser/issues");
pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons", false);
pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features", false);
// Firefox's built-in add-ons update from Mozilla's update server: not for JBrowser. (JBrowser's own updates come
// from jbrowser.app: build/application.ini.in.)
pref("extensions.systemAddon.update.enabled", false);
pref("extensions.systemAddon.update.url", "");
// Connectivity checks against Mozilla's servers, and the region lookup.
pref("network.captive-portal-service.enabled", false);
pref("network.connectivity-service.enabled", false);
pref("browser.region.update.enabled", false);

// ------------------------------------------------------------------ extensions
// uBlock Origin comes with JBrowser (distribution\extensions); install it into every new profile.
pref("extensions.installDistroAddons", true);
