/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// The new card page (about:newcard). It runs in the parent process, next to the window it's in.

const win = window.browsingContext.topChromeWindow;
const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
const HIDDEN = "jbrowser.newcard.hidden";
const MAX_SITES = 12;

const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    k == "class" ? (node.className = v) : node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
};

const readList = (pref, parse) => {
  try {
    return parse(Services.prefs.getStringPref(pref, ""));
  } catch (e) {
    return [];
  }
};
const hidden = () => readList(HIDDEN, JSON.parse);
const nameOf = url => new URL(url).host.replace(/^www\./, "");

/** The sites visited most, one page of each; JBrowser's own suggestions until there are enough. */
async function sites() {
  const skip = new Set(hidden());
  const list = [];
  const add = (url, title) => {
    const name = nameOf(url);
    if (list.length < MAX_SITES && !skip.has(name) && !list.some(s => s.name == name)) {
      list.push({ url, name, title });
    }
  };
  if (!win.JBSpaces.privateWindow) {
    try {
      const db = await PlacesUtils.promiseDBConnection();
      const rows = await db.executeCached(
        `SELECT url, title, MAX(frecency) AS score FROM moz_places
         WHERE hidden = 0 AND last_visit_date NOTNULL AND visit_count > 1 AND url BETWEEN 'http' AND 'httpz'
         GROUP BY rev_host ORDER BY score DESC LIMIT 24`);
      for (const row of rows) {
        add(row.getResultByName("url"), row.getResultByName("title") || "");
      }
    } catch (e) {
      console.error("JBrowser new card: history", e);
    }
  }
  for (const url of readList("jbrowser.newcard.sites", text => text.split(",").filter(Boolean))) {
    if (list.length < 5) {
      add(url, "");
    }
  }
  return list;
}

/** Open an address here, or in a card of its own (Ctrl or middle click). */
function go(event, url) {
  event.preventDefault();
  if (event.button == 1 || event.ctrlKey) {
    win.gBrowser.addTrustedTab(url, { userContextId: win.JBSpaces.active?.userContextId || 0, inBackground: true });
  } else if (event.button == 0) {
    win.openTrustedLinkIn(url, "current");
  }
}

function siteMenu(event, site) {
  event.preventDefault();
  const doc = win.document;
  doc.getElementById("jb-site-menu")?.remove();
  const menu = doc.createXULElement("menupopup");
  menu.id = "jb-site-menu";
  const item = (label, run) => {
    const mi = doc.createXULElement("menuitem");
    mi.setAttribute("label", label);
    mi.addEventListener("command", run);
    menu.append(mi);
  };
  item("Open in a new card", () => (win.gBrowser.selectedTab = win.JBSpaces.newCard(win.JBSpaces.active, site.url)));
  if (!win.JBSpaces.privateWindow) {
    item("Add to favourites", () => win.JBFavourites.add(site.url));
  }
  item("Remove", () => {
    Services.prefs.setStringPref(HIDDEN, JSON.stringify([...hidden(), site.name]));
    render();
  });
  doc.getElementById("mainPopupSet").append(menu);
  menu.openPopupAtScreen(event.screenX, event.screenY, true);
}

async function render() {
  const nodes = (await sites()).map(site => {
    const link = el("a", { class: "site", href: site.url, title: site.title || site.name, draggable: "false" },
      el("span", { class: "slab" }, win.JBIcons.site(site.url, document)),
      el("span", { class: "name" }, site.name));
    link.addEventListener("click", e => go(e, site.url));
    link.addEventListener("auxclick", e => e.button == 1 && go(e, site.url));
    link.addEventListener("contextmenu", e => siteMenu(e, site));
    return link;
  });
  document.getElementById("sites").replaceChildren(...nodes);
  const closed = win.JBSpaces.privateWindow ? [] : (win.SessionStore.getClosedTabDataForWindow(win) || [])
    .map((c, index) => ({ index, title: c.title, url: c.state?.entries?.at(-1)?.url || "" }))
    .filter(c => /^https?:/.test(c.url)).slice(0, 4);
  document.getElementById("closed").replaceChildren(...(closed.length ? [el("h2", {}, "Recently closed")] : []),
    ...closed.map(c => {
      const row = el("button", { class: "closed", title: c.url }, win.JBIcons.site(c.url, document),
                     el("span", {}, c.title || c.url));
      row.addEventListener("click", () => win.SessionWindowUI.undoCloseTab(win, c.index));
      return row;
    }));
}

document.addEventListener("DOMContentLoaded", () => {
  document.documentElement.style.setProperty("--space", win.JBSpaces?.active?.color || "#3d6df2");
  const search = document.getElementById("search");
  if (win.JBSpaces?.privateWindow) {
    document.title = "Incognito";
    document.documentElement.style.colorScheme = "dark";
    document.querySelector("link[rel=icon]").href = "chrome://branding/content/about-logo-private.png";
    search.before(el("div", { id: "incognito" }, el("img", { src: "chrome://branding/content/about-logo-private@2x.png", alt: "" }),
                     el("p", {}, "Nothing from this window is kept once you close it.")));
  }
  search.addEventListener("click", () => win.JBLazy.open("current"));
  // Type anywhere on the page: it goes to the Lazy Toolbar.
  document.addEventListener("keydown", e => {
    if (e.key.length == 1 && e.key != " " && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      win.JBLazy.open("current", e.key);
      win.JBLazy.input.setSelectionRange(1, 1);
    }
  });
  render();
});
// Shown again after a while (another card was closed meanwhile): bring the lists up to date.
document.addEventListener("visibilitychange", () => document.hidden || render());
