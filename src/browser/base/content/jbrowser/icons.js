/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

"use strict";

// The icons of spaces: JBrowser's own symbols in frosted glass (glyphs/*.png, rendered by brand/glyphs.py), on a tile
// of the space's colour. A space stores the symbol's name. Spaces from JBrowser 2 and earlier builds store an emoji:
// the ones JBrowser used to offer have a symbol; any other emoji is shown as it is.

var JBIcons = {
  HTML: "http://www.w3.org/1999/xhtml",
  NAMES: ["home", "work", "star", "study", "books", "code", "lab", "ideas", "chat", "news", "globe", "travel", "music",
          "games", "photo", "sport", "food", "shopping", "heart"],
  EMOJI: {
    "🏠": "home", "💼": "work", "✨": "star", "⭐": "star", "🎓": "study", "🎮": "games", "🛒": "shopping", "📚": "books",
    "🎵": "music", "🧪": "lab", "✈️": "travel", "💡": "ideas", "❤️": "heart", "🌐": "globe", "📰": "news", "🏃": "sport",
    "🍳": "food", "🕶️": "incognito", "💻": "code", "💬": "chat", "📷": "photo",
  },

  /** The symbol's name for what a space stores, or null for an emoji that has none. */
  name(icon) {
    if (icon == "incognito" || this.NAMES.includes(icon)) {
      return icon;
    }
    return this.EMOJI[icon] || (icon ? null : "globe");
  },

  url(icon) {
    const name = this.name(icon);
    return name ? `chrome://browser/content/jbrowser/glyphs/${name}.png` : null;
  },

  /** A tile: the space's icon on its colour. ``doc``: the document it's for (settings and new card pages too). */
  tile(space, cls = "", doc = document) {
    const tile = doc.createElementNS(this.HTML, "span");
    tile.className = `jb-tile-icon ${cls}`;
    tile.style.setProperty("--tile", space.color);
    const url = this.url(space.icon);
    if (url) {
      const img = doc.createElementNS(this.HTML, "img");
      img.src = url;
      img.alt = "";
      img.draggable = false;
      tile.append(img);
    } else {
      tile.textContent = space.icon;
    }
    return tile;
  },

  /** A site's icon (from Firefox's store of favicons); until it has one, the first letter of its name. */
  site(url, doc = document) {
    const holder = doc.createElementNS(this.HTML, "span");
    holder.className = "jb-site-icon";
    this.setSite(holder, url);
    return holder;
  },

  async setSite(holder, url, known = null) {
    const key = known || url;
    if (holder._jbSite == key) {
      return;
    }
    holder._jbSite = key;
    let icon = known;
    if (!icon) {
      const uri = URL.canParse(url) ? Services.io.newURI(url) : null;
      icon = uri && (await PlacesUtils.favicons.getFaviconForPage(uri).catch(() => null)) ? `page-icon:${url}` : null;
      if (holder._jbSite != key) {
        return;
      }
    }
    if (icon) {
      const img = holder.ownerDocument.createElementNS(this.HTML, "img");
      img.src = icon;
      img.alt = "";
      img.draggable = false;
      holder.replaceChildren(img);
    } else {
      let host = "";
      try {
        host = new URL(url).hostname;
        host = Services.eTLD.getBaseDomainFromHost(host);    // "w" for en.wikipedia.org; local names have none
      } catch (e) {}
      holder.replaceChildren((host || "?")[0].toUpperCase());
      holder._jbSite = "";                                   // look again next time: it may have one by then
    }
  },
};
