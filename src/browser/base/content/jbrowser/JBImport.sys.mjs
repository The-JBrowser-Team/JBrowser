/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

// Import from JBrowser 2: its data folder (%APPDATA%\JBrowser, or a portable folder) into this profile.
//   spaces        session.json: names, icons, colours and proxies (a space with the same name is reused)
//   cards         session.json: the cards that were open, asleep until you look at them, at their widths
//   bookmarks     bookmarks.json: the favourites bar to the bookmarks toolbar, the rest to Other bookmarks
//   history       history.sqlite3 (read from a copy, so JBrowser 2 can stay open)
//   favourites    favourites.json: the sidebar's favourites
//   scripts       userscripts.json: user scripts and styles, with their spaces
//   passwords     vault.bin: unlocked with Windows (DPAPI), or with its master password (scrypt, AES-GCM),
//                 then added to the password manager (duplicates are skipped)
//   settings      settings.json: the look, the canvas, reading mode, downloads, secure DNS, search, sleep,
//                 privacy switches, site zoom and search keywords
// Nothing in the JBrowser 2 folder is changed.

import { ctypes } from "resource://gre/modules/ctypes.sys.mjs";
import { readSpaces } from "chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  ContextualIdentityService: "resource://gre/modules/ContextualIdentityService.sys.mjs",
  JBProxies: "chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs",
  JBUserScripts: "chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs",
  LoginHelper: "resource://gre/modules/LoginHelper.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  Sqlite: "resource://gre/modules/Sqlite.sys.mjs",
  normalizeScript: "chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs",
});

export const ITEMS = ["spaces", "cards", "bookmarks", "history", "favourites", "scripts", "passwords", "settings"];

const LABELS = {
  spaces: "Spaces", cards: "Open cards", bookmarks: "Bookmarks", history: "History", favourites: "Favourites",
  scripts: "User scripts and styles", passwords: "Passwords", settings: "Settings",
};

// ------------------------------------------------------------------------------------------------ helpers
function bytesFromBase64(s) {
  if (Uint8Array.fromBase64) {
    return Uint8Array.fromBase64(s);
  }
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

async function readJSON(folder, name, fallback) {
  try {
    return await IOUtils.readJSON(PathUtils.join(folder, name));
  } catch (e) {
    return fallback;
  }
}

/** Windows DPAPI, as JBrowser 2 used it (with the entropy "JBrowser"): bytes in, bytes out. */
function dpapiUnprotect(data, entropy = "JBrowser") {
  const BYTE = ctypes.uint8_t;
  const DATA_BLOB = new ctypes.StructType("DATA_BLOB", [{ cbData: ctypes.uint32_t }, { pbData: ctypes.voidptr_t }]);
  const crypt32 = ctypes.open("Crypt32");
  const kernel32 = ctypes.open("Kernel32");
  try {
    const unprotect = crypt32.declare("CryptUnprotectData", ctypes.winapi_abi, ctypes.uint32_t, DATA_BLOB.ptr,
                                      ctypes.voidptr_t, DATA_BLOB.ptr, ctypes.voidptr_t, ctypes.voidptr_t,
                                      ctypes.uint32_t, DATA_BLOB.ptr);
    const localFree = kernel32.declare("LocalFree", ctypes.winapi_abi, ctypes.voidptr_t, ctypes.voidptr_t);
    const input = BYTE.array(data.length)(Array.from(data));
    const inBlob = new DATA_BLOB(data.length, input);
    const entropyBytes = new TextEncoder().encode(entropy);
    const entropyData = BYTE.array(entropyBytes.length)(Array.from(entropyBytes));
    const entropyBlob = new DATA_BLOB(entropyBytes.length, entropyData);
    const outBlob = new DATA_BLOB();
    const CRYPTPROTECT_UI_FORBIDDEN = 1;
    if (!unprotect(inBlob.address(), null, entropyBlob.address(), null, null, CRYPTPROTECT_UI_FORBIDDEN,
                   outBlob.address())) {
      throw new Error(`Windows couldn't unlock it (error ${ctypes.winLastError})`);
    }
    try {
      return new Uint8Array(ctypes.cast(outBlob.pbData, BYTE.array(outBlob.cbData).ptr).contents);
    } finally {
      localFree(outBlob.pbData);
    }
  } finally {
    crypt32.close();
    kernel32.close();
  }
}

async function aesGcmDecrypt(key, nonce, data, aad) {
  const k = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(aad), tagLength: 128 }, k, data));
}

/** PBKDF2-HMAC-SHA256 with one iteration, as scrypt uses it: each 32-byte block is HMAC(password, salt || i).
 * (Firefox's own PBKDF2 refuses a single iteration.) */
async function pbkdf2(password, salt, bytes) {
  const key = await crypto.subtle.importKey("raw", password, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const out = new Uint8Array(bytes);
  const block = new Uint8Array(salt.length + 4);
  block.set(salt);
  const view = new DataView(block.buffer);
  for (let i = 1, at = 0; at < bytes; i++, at += 32) {
    view.setUint32(salt.length, i);
    const t = new Uint8Array(await crypto.subtle.sign("HMAC", key, block));
    out.set(t.subarray(0, Math.min(32, bytes - at)), at);
  }
  return out;
}

/** The Salsa20/8 core, in place on 16 words at ``o`` of ``B``. */
function salsa8(B, o) {
  let x0 = B[o], x1 = B[o + 1], x2 = B[o + 2], x3 = B[o + 3], x4 = B[o + 4], x5 = B[o + 5], x6 = B[o + 6],
      x7 = B[o + 7], x8 = B[o + 8], x9 = B[o + 9], x10 = B[o + 10], x11 = B[o + 11], x12 = B[o + 12],
      x13 = B[o + 13], x14 = B[o + 14], x15 = B[o + 15];
  let u;
  for (let i = 0; i < 8; i += 2) {
    u = (x0 + x12) | 0; x4 ^= (u << 7) | (u >>> 25);
    u = (x4 + x0) | 0; x8 ^= (u << 9) | (u >>> 23);
    u = (x8 + x4) | 0; x12 ^= (u << 13) | (u >>> 19);
    u = (x12 + x8) | 0; x0 ^= (u << 18) | (u >>> 14);
    u = (x5 + x1) | 0; x9 ^= (u << 7) | (u >>> 25);
    u = (x9 + x5) | 0; x13 ^= (u << 9) | (u >>> 23);
    u = (x13 + x9) | 0; x1 ^= (u << 13) | (u >>> 19);
    u = (x1 + x13) | 0; x5 ^= (u << 18) | (u >>> 14);
    u = (x10 + x6) | 0; x14 ^= (u << 7) | (u >>> 25);
    u = (x14 + x10) | 0; x2 ^= (u << 9) | (u >>> 23);
    u = (x2 + x14) | 0; x6 ^= (u << 13) | (u >>> 19);
    u = (x6 + x2) | 0; x10 ^= (u << 18) | (u >>> 14);
    u = (x15 + x11) | 0; x3 ^= (u << 7) | (u >>> 25);
    u = (x3 + x15) | 0; x7 ^= (u << 9) | (u >>> 23);
    u = (x7 + x3) | 0; x11 ^= (u << 13) | (u >>> 19);
    u = (x11 + x7) | 0; x15 ^= (u << 18) | (u >>> 14);
    u = (x0 + x3) | 0; x1 ^= (u << 7) | (u >>> 25);
    u = (x1 + x0) | 0; x2 ^= (u << 9) | (u >>> 23);
    u = (x2 + x1) | 0; x3 ^= (u << 13) | (u >>> 19);
    u = (x3 + x2) | 0; x0 ^= (u << 18) | (u >>> 14);
    u = (x5 + x4) | 0; x6 ^= (u << 7) | (u >>> 25);
    u = (x6 + x5) | 0; x7 ^= (u << 9) | (u >>> 23);
    u = (x7 + x6) | 0; x4 ^= (u << 13) | (u >>> 19);
    u = (x4 + x7) | 0; x5 ^= (u << 18) | (u >>> 14);
    u = (x10 + x9) | 0; x11 ^= (u << 7) | (u >>> 25);
    u = (x11 + x10) | 0; x8 ^= (u << 9) | (u >>> 23);
    u = (x8 + x11) | 0; x9 ^= (u << 13) | (u >>> 19);
    u = (x9 + x8) | 0; x10 ^= (u << 18) | (u >>> 14);
    u = (x15 + x14) | 0; x12 ^= (u << 7) | (u >>> 25);
    u = (x12 + x15) | 0; x13 ^= (u << 9) | (u >>> 23);
    u = (x13 + x12) | 0; x14 ^= (u << 13) | (u >>> 19);
    u = (x14 + x13) | 0; x15 ^= (u << 18) | (u >>> 14);
  }
  B[o] += x0; B[o + 1] += x1; B[o + 2] += x2; B[o + 3] += x3; B[o + 4] += x4; B[o + 5] += x5;
  B[o + 6] += x6; B[o + 7] += x7; B[o + 8] += x8; B[o + 9] += x9; B[o + 10] += x10; B[o + 11] += x11;
  B[o + 12] += x12; B[o + 13] += x13; B[o + 14] += x14; B[o + 15] += x15;
}

/** scrypt's BlockMix with Salsa20/8: X (32r words) in place, Y scratch. */
function blockMix(X, Y, r) {
  const T = new Uint32Array(16);
  T.set(X.subarray((2 * r - 1) * 16, 2 * r * 16));
  for (let i = 0; i < 2 * r; i++) {
    for (let j = 0; j < 16; j++) {
      T[j] ^= X[i * 16 + j];
    }
    salsa8(T, 0);
    Y.set(T, i * 16);
  }
  for (let i = 0; i < r; i++) {
    X.set(Y.subarray(2 * i * 16, 2 * i * 16 + 16), i * 16);
    X.set(Y.subarray((2 * i + 1) * 16, (2 * i + 1) * 16 + 16), (i + r) * 16);
  }
}

/** scrypt (RFC 7914), as Python's cryptography library computes it for JBrowser 2's vault. */
export async function scrypt(password, salt, n, r, p, length) {
  const words = 32 * r;
  const B = await pbkdf2(password, salt, p * 128 * r);
  const view = new DataView(B.buffer);
  const X = new Uint32Array(words);
  const Y = new Uint32Array(words);
  const V = new Uint32Array(words * n);
  for (let block = 0; block < p; block++) {
    const base = block * 128 * r;
    for (let i = 0; i < words; i++) {
      X[i] = view.getUint32(base + i * 4, true);
    }
    for (let i = 0; i < n; i++) {
      V.set(X, i * words);
      blockMix(X, Y, r);
    }
    for (let i = 0; i < n; i++) {
      const j = X[(2 * r - 1) * 16] & (n - 1);
      for (let k = 0; k < words; k++) {
        X[k] ^= V[j * words + k];
      }
      blockMix(X, Y, r);
    }
    for (let i = 0; i < words; i++) {
      view.setUint32(base + i * 4, X[i], true);
    }
  }
  return pbkdf2(password, B, length);
}

// ------------------------------------------------------------------------------------------------ the import
export const JBImport = {
  ITEMS,
  LABELS,

  /** JBrowser 2's data folder: jbrowser.import.folder if set (a portable copy), else %APPDATA%\JBrowser. */
  defaultFolder() {
    const custom = Services.prefs.getStringPref("jbrowser.import.folder", "");
    if (custom) {
      return custom;
    }
    try {
      return PathUtils.join(Services.dirsvc.get("AppData", Ci.nsIFile).path, "JBrowser");
    } catch (e) {
      return "";
    }
  },

  /** What a JBrowser 2 folder holds: { found, folder, saved, counts: {item: number|string} }. */
  async inspect(folder = this.defaultFolder()) {
    const out = { found: false, folder, saved: null, counts: {} };
    if (!folder || !(await IOUtils.exists(PathUtils.join(folder, "settings.json"))) &&
        !(await IOUtils.exists(PathUtils.join(folder, "session.json")))) {
      return out;
    }
    out.found = true;
    const session = await readJSON(folder, "session.json", {});
    const spaces = (session.spaces || []).filter(s => s && s.name);
    out.saved = session.saved ? new Date(session.saved * 1000) : null;
    out.counts.spaces = spaces.length;
    out.counts.cards = spaces.reduce((n, s) => n + (s.tabs || []).filter(t => t.url).length, 0);
    out.counts.bookmarks = (await readJSON(folder, "bookmarks.json", [])).length || 0;
    out.counts.favourites = (await readJSON(folder, "favourites.json", [])).length || 0;
    out.counts.scripts = (await readJSON(folder, "userscripts.json", [])).length || 0;
    out.counts.history = (await IOUtils.exists(PathUtils.join(folder, "history.sqlite3"))) ? "yes" : 0;
    out.counts.settings = (await IOUtils.exists(PathUtils.join(folder, "settings.json"))) ? "yes" : 0;
    try {
      const vault = await IOUtils.readJSON(PathUtils.join(folder, "vault.bin"));
      out.counts.passwords = vault.data ? (vault.mode == "master" ? "locked" : "yes") : 0;
    } catch (e) {
      out.counts.passwords = 0;
    }
    return out;
  },

  /**
   * Import the chosen items. options: { items: [...], window, password (for a master-password vault),
   * askPassword: () => string|null }. Resolves to [{ item, label, ok, text }].
   */
  async run(folder, options = {}) {
    const items = options.items || ITEMS;
    const results = [];
    const context = { folder, window: options.window, spaceMap: new Map() };
    // Spaces first: cards, favourites and scripts refer to them.
    if (items.includes("spaces") || items.includes("cards") || items.includes("scripts")) {
      try {
        const n = await this._spaces(context);
        if (items.includes("spaces")) {
          results.push({ item: "spaces", ok: true, text: n ? `${n} new space${n == 1 ? "" : "s"}` : "already here" });
        }
      } catch (e) {
        results.push({ item: "spaces", ok: false, text: String(e.message || e) });
      }
    }
    for (const item of ITEMS.filter(i => i != "spaces" && items.includes(i))) {
      try {
        const text = await this[`_${item}`](context, options);
        results.push({ item, ok: true, text });
      } catch (e) {
        console.error(`JBrowser import: ${item}`, e);
        results.push({ item, ok: false, text: String(e.message || e) });
      }
    }
    for (const r of results) {
      r.label = LABELS[r.item];
    }
    Services.prefs.setStringPref("jbrowser.import.last", new Date().toISOString());
    return results;
  },

  // ---------------------------------------------------------------- spaces
  async _spaces(context) {
    const session = await readJSON(context.folder, "session.json", {});
    const list = readSpaces();
    const CIS = lazy.ContextualIdentityService;
    let created = 0;
    for (const old of session.spaces || []) {
      if (!old?.name) {
        continue;
      }
      let space = list.find(s => s.name.toLowerCase() == old.name.toLowerCase());
      if (!space) {
        space = { id: `space-${Date.now().toString(36)}${created}`, name: old.name, icon: old.icon || "🌐",
                  color: old.color || "#4c8dff" };
        space.userContextId = CIS.create(space.name, "circle", "blue").userContextId;
        list.push(space);
        created++;
      }
      if (old.proxy && typeof old.proxy == "object" && !space.proxy) {
        const { mode, type, host, port, username } = old.proxy;
        space.proxy = { mode: mode == "inherit" ? "inherit" : mode, type, host, port, username };
        if (username && old.proxy.password) {
          const secret = this._secret(old.proxy.password);
          if (secret) {
            await lazy.JBProxies.setPassword(space.proxy, secret);
          }
        }
      }
      context.spaceMap.set(old.id, space);
    }
    Services.prefs.setStringPref("jbrowser.spaces", JSON.stringify(list));
    return created;
  },

  /** JBrowser 2's protected secrets: "dpapi:<base64>" or "plain:<text>". */
  _secret(value) {
    if (!value) {
      return "";
    }
    if (value.startsWith("dpapi:")) {
      try {
        return new TextDecoder().decode(dpapiUnprotect(bytesFromBase64(value.slice(6))));
      } catch (e) {
        return "";
      }
    }
    return value.startsWith("plain:") ? value.slice(6) : value;
  },

  // ---------------------------------------------------------------- cards
  async _cards(context) {
    const win = context.window || Services.wm.getMostRecentWindow("navigator:browser");
    if (!win?.gBrowser) {
      throw new Error("no JBrowser window is open");
    }
    const session = await readJSON(context.folder, "session.json", {});
    let n = 0;
    for (const old of session.spaces || []) {
      const space = context.spaceMap.get(old.id);
      for (const t of old.tabs || []) {
        if (!/^(https?|file):/i.test(t.url || "")) {
          continue;
        }
        const tab = win.gBrowser.addTrustedTab(t.url, {
          userContextId: space?.userContextId || 0,
          inBackground: true,
          skipAnimation: true,
          createLazyBrowser: true,
          lazyTabTitle: t.title || t.url,
        });
        const width = Math.round((parseFloat(t.width) || 0.5) * 100);
        tab.setAttribute("jb-width", String(width));
        win.SessionStore.setCustomTabValue(tab, "jbWidth", String(width));
        if (space && space != win.JBSpaces?.active) {
          win.gBrowser.hideTab(tab);
        }
        n++;
      }
    }
    return `${n} card${n == 1 ? "" : "s"}, asleep until you open them`;
  },

  // ---------------------------------------------------------------- bookmarks
  async _bookmarks(context) {
    const PU = lazy.PlacesUtils;
    const bookmarks = await readJSON(context.folder, "bookmarks.json", []);
    const bar = [];
    const other = [];
    let n = 0;
    let skipped = 0;
    const folderIn = (list, title) => {
      let folder = list.find(x => x.type == PU.bookmarks.TYPE_FOLDER && x.title == title);
      if (!folder) {
        folder = { type: PU.bookmarks.TYPE_FOLDER, title, children: [] };
        list.push(folder);
      }
      return folder.children;
    };
    for (const b of bookmarks) {
      if (!b?.url || !/^(https?|file|ftp):/i.test(b.url)) {
        continue;
      }
      if (await PU.bookmarks.fetch({ url: b.url })) {
        skipped++;
        continue;
      }
      let target = b.on_bar !== false ? bar : other;
      if (b.folder) {
        target = folderIn(target, b.folder);
      }
      target.push({ url: b.url, title: b.title || b.url,
                    dateAdded: b.created ? new Date(b.created * 1000) : new Date() });
      n++;
    }
    if (bar.length) {
      await PU.bookmarks.insertTree({ guid: PU.bookmarks.toolbarGuid, children: bar });
    }
    if (other.length) {
      await PU.bookmarks.insertTree({ guid: PU.bookmarks.unfiledGuid, children: other });
    }
    return `${n} bookmark${n == 1 ? "" : "s"}${skipped ? ` (${skipped} already here)` : ""}`;
  },

  // ---------------------------------------------------------------- history
  async _history(context) {
    const source = PathUtils.join(context.folder, "history.sqlite3");
    if (!(await IOUtils.exists(source))) {
      return "none";
    }
    // A copy: JBrowser 2 may be open, and its database is never touched.
    const temp = PathUtils.join(PathUtils.tempDir, `jbrowser-import-${Date.now()}`);
    await IOUtils.makeDirectory(temp);
    const copy = PathUtils.join(temp, "history.sqlite3");
    for (const suffix of ["", "-wal", "-shm"]) {
      if (await IOUtils.exists(source + suffix)) {
        await IOUtils.copy(source + suffix, copy + suffix);
      }
    }
    let pages = new Map();
    let db;
    try {
      db = await lazy.Sqlite.openConnection({ path: copy });
      const rows = await db.execute("SELECT url, title, ts FROM visits ORDER BY ts DESC LIMIT 100000");
      for (const row of rows) {
        const url = row.getResultByName("url");
        if (!/^(https?|file):/i.test(url || "")) {
          continue;
        }
        let page = pages.get(url);
        if (!page) {
          page = { url, visits: [] };
          const title = row.getResultByName("title");
          if (title) {
            page.title = title;
          }
          pages.set(url, page);
        }
        if (page.visits.length < 20) {
          page.visits.push({ date: new Date(row.getResultByName("ts") * 1000),
                             transition: lazy.PlacesUtils.history.TRANSITIONS.LINK });
        }
      }
    } finally {
      await db?.close();
      await IOUtils.remove(temp, { recursive: true, ignoreAbsent: true });
    }
    const all = [...pages.values()];
    for (let i = 0; i < all.length; i += 500) {
      await lazy.PlacesUtils.history.insertMany(all.slice(i, i + 500));
    }
    return `${all.length} page${all.length == 1 ? "" : "s"}`;
  },

  // ---------------------------------------------------------------- favourites
  async _favourites(context) {
    const old = await readJSON(context.folder, "favourites.json", []);
    let list = [];
    try {
      list = JSON.parse(Services.prefs.getStringPref("jbrowser.favourites", "[]"));
    } catch (e) {}
    let n = 0;
    for (const f of old) {
      if (f?.url && !list.some(x => x.url == f.url) && list.length < 16) {
        list.push({ id: f.id || Math.random().toString(36).slice(2, 14), url: f.url, title: f.title || "" });
        n++;
      }
    }
    Services.prefs.setStringPref("jbrowser.favourites", JSON.stringify(list));
    return `${n} favourite${n == 1 ? "" : "s"}`;
  },

  // ---------------------------------------------------------------- user scripts
  async _scripts(context) {
    const old = await readJSON(context.folder, "userscripts.json", []);
    const scripts = await lazy.JBUserScripts.list();
    let n = 0;
    for (const s of old) {
      if (!s?.code || scripts.some(x => x.id == s.id)) {
        continue;
      }
      const spaces = (s.spaces || []).map(id => context.spaceMap.get(id)?.id).filter(Boolean);
      scripts.push(lazy.normalizeScript({ ...s, spaces }));
      n++;
    }
    await lazy.JBUserScripts.save(scripts);
    return `${n} script${n == 1 ? "" : "s"}`;
  },

  // ---------------------------------------------------------------- passwords
  /** The vault's entries: [{origin, username, password, ...}]. */
  async readVault(folder, password = null) {
    const h = await IOUtils.readJSON(PathUtils.join(folder, "vault.bin"));
    if (!h.data) {
      return [];
    }
    let key;
    if (h.mode == "master") {
      if (!password) {
        throw new Error("the vault needs its master password");
      }
      const kdf = h.kdf || { n: 2 ** 17, r: 8, p: 1 };
      const kek = await scrypt(new TextEncoder().encode(password), bytesFromBase64(h.salt), kdf.n, kdf.r, kdf.p, 32);
      try {
        key = await aesGcmDecrypt(kek, bytesFromBase64(h.key_nonce), bytesFromBase64(h.wrapped_key),
                                  "jbrowser-vault-key-v1");
      } catch (e) {
        throw new Error("wrong master password");
      }
    } else {
      key = dpapiUnprotect(bytesFromBase64(h.wrapped_key));
    }
    const plain = await aesGcmDecrypt(key, bytesFromBase64(h.nonce), bytesFromBase64(h.data),
                                      "jbrowser-vault-data-v1");
    return JSON.parse(new TextDecoder().decode(plain)).entries || [];
  },

  async _passwords(context, options) {
    const path = PathUtils.join(context.folder, "vault.bin");
    if (!(await IOUtils.exists(path))) {
      return "none";
    }
    const header = await IOUtils.readJSON(path);
    let password = options.password || null;
    if (header.mode == "master" && !password && options.askPassword) {
      password = await options.askPassword();
      if (!password) {
        return "skipped (no master password)";
      }
    }
    const entries = await this.readVault(context.folder, password);
    const logins = entries.filter(e => e.origin && e.password).map(e => {
      const login = { origin: e.origin, formActionOrigin: e.origin, httpRealm: null, username: e.username || "",
                      password: e.password, usernameElement: "", passwordElement: "" };
      for (const [key, value] of [["timeCreated", e.created], ["timePasswordChanged", e.updated],
                                  ["timeLastUsed", e.last_used]]) {
        if (value > 0) {
          login[key] = Math.round(value * 1000);
        }
      }
      return login;
    });
    const imported = await lazy.LoginHelper.maybeImportLogins(logins);
    const added = imported.filter(r => r.result == "added").length;
    return `${added} password${added == 1 ? "" : "s"}${logins.length - added ? ` (${logins.length - added} already here)` : ""}`;
  },

  // ---------------------------------------------------------------- settings
  async _settings(context) {
    const s = await readJSON(context.folder, "settings.json", {});
    const done = [];
    const set = (pref, value, label) => {
      if (value === undefined || value === null) {
        return;
      }
      if (typeof value == "boolean") {
        Services.prefs.setBoolPref(pref, value);
      } else if (typeof value == "number") {
        Services.prefs.setIntPref(pref, Math.round(value));
      } else {
        Services.prefs.setStringPref(pref, String(value));
      }
      if (label && !done.includes(label)) {
        done.push(label);
      }
    };
    // The look and the canvas.
    if (s["appearance.material"]) {
      set("jbrowser.material", s["appearance.material"] == "solid" ? "solid" : "acrylic", "look");
    }
    if (typeof s["appearance.tint"] == "string") {
      set("jbrowser.tint", s["appearance.tint"], "look");
    }
    if (s["canvas.default_width"]) {
      set("jbrowser.canvas.defaultWidth", Math.max(15, Math.min(100, s["canvas.default_width"] * 100)), "canvas");
    }
    if (typeof s["canvas.show_minimap"] == "boolean") {
      set("jbrowser.canvas.minimap", s["canvas.show_minimap"], "canvas");
    }
    // Reading mode.
    if (["auto", "light", "sepia", "dark"].includes(s["reading.theme"])) {
      set("reader.color_scheme", s["reading.theme"], "reading mode");
    }
    if (s["reading.font"]) {
      set("reader.font_type", s["reading.font"] == "sans" ? "sans-serif" : "serif", "reading mode");
    }
    // Downloads.
    if (["off", "standard", "strict"].includes(s["downloads.protection"])) {
      set("jbrowser.downloads.protection", s["downloads.protection"], "downloads");
    }
    if (typeof s["downloads.ask"] == "boolean") {
      set("browser.download.useDownloadDir", !s["downloads.ask"], "downloads");
    }
    if (s["downloads.directory"]) {
      set("browser.download.dir", s["downloads.directory"], "downloads");
      set("browser.download.folderList", 2);
    }
    // Secure DNS.
    const dns = { quad9: "https://dns.quad9.net/dns-query", cloudflare: "https://mozilla.cloudflare-dns.com/dns-query" };
    if (dns[s["network.dns_mode"]]) {
      set("network.trr.mode", 2, "secure DNS");
      set("network.trr.uri", dns[s["network.dns_mode"]]);
      set("network.trr.custom_uri", dns[s["network.dns_mode"]]);
    } else if (s["network.dns_mode"] == "system") {
      set("network.trr.mode", 5, "secure DNS");
    }
    // The memory saver.
    const sleep = { off: 0, minimal: 30, moderate: 20, maximum: 10 }[s["performance.sleep_preset"]];
    if (sleep !== undefined) {
      set("jbrowser.memorySaver.minutes", sleep, "memory saver");
    }
    // Privacy switches.
    if (typeof s["privacy.gpc"] == "boolean") {
      set("privacy.globalprivacycontrol.enabled", s["privacy.gpc"], "privacy");
    }
    if (s["privacy.https_upgrade"] === true) {
      set("dom.security.https_only_mode", true, "privacy");
    }
    if (typeof s["privacy.block_autoplay"] == "boolean") {
      set("media.autoplay.default", s["privacy.block_autoplay"] ? 5 : 1, "privacy");
    }
    if (typeof s["passwords.offer_save"] == "boolean") {
      set("signon.rememberSignons", s["passwords.offer_save"], "passwords");
    }
    if (typeof s["passwords.autofill"] == "boolean") {
      set("signon.autofillForms", s["passwords.autofill"], "passwords");
    }
    const clear = Array.isArray(s["privacy.clear_on_exit"]) ? s["privacy.clear_on_exit"] : [];
    if (clear.length) {
      set("privacy.sanitize.sanitizeOnShutdown", true, "clear on exit");
      set("privacy.clearOnShutdown_v2.historyFormDataAndDownloads", clear.includes("history") || clear.includes("downloads"));
      set("privacy.clearOnShutdown_v2.cookiesAndStorage", clear.includes("cookies"));
      set("privacy.clearOnShutdown_v2.cache", clear.includes("cache"));
    }
    // Sites where JBrowser 2's blocking was off: a tracking protection exception each.
    for (const host of Array.isArray(s["privacy.allowlist"]) ? s["privacy.allowlist"] : []) {
      try {
        const principal = Services.scriptSecurityManager.createContentPrincipalFromOrigin(`https://${host}`);
        Services.perms.addFromPrincipal(principal, "trackingprotection", Services.perms.ALLOW_ACTION);
        if (!done.includes("blocking exceptions")) {
          done.push("blocking exceptions");
        }
      } catch (e) {}
    }
    // The search engine, if Firefox has it.
    const engines = { google: "Google", duckduckgo: "DuckDuckGo", bing: "Bing", brave: "Brave",
                      startpage: "Startpage", ecosia: "Ecosia", kagi: "Kagi" };
    const engineName = engines[s["search.engine"]];
    if (engineName) {
      const search = lazy.SearchService;
      const engine = search.getEngineByName(engineName) ||
        (await search.getVisibleEngines()).find(e => e.name.toLowerCase().startsWith(engineName.toLowerCase()));
      if (engine) {
        await search.setDefault(engine, search.CHANGE_REASON.USER);
        done.push(`search (${engine.name})`);
      }
    }
    // Search keywords ("g cats"): Firefox's keywords.
    for (const k of Array.isArray(s["search.keywords"]) ? s["search.keywords"] : []) {
      if (!k?.keyword || !k.url?.includes("{query}")) {
        continue;
      }
      try {
        if (!(await lazy.PlacesUtils.keywords.fetch(k.keyword))) {
          await lazy.PlacesUtils.keywords.insert({ keyword: k.keyword, url: k.url.replace("{query}", "%s") });
          if (!done.includes("search keywords")) {
            done.push("search keywords");
          }
        }
      } catch (e) {}
    }
    // Zoom per site.
    const zooms = s["zoom.sites"] && typeof s["zoom.sites"] == "object" ? Object.entries(s["zoom.sites"]) : [];
    const contentPrefs = Cc["@mozilla.org/content-pref/service;1"].getService(Ci.nsIContentPrefService2);
    for (const [host, zoom] of zooms) {
      if (host && zoom > 0 && zoom != 1) {
        await new Promise(resolve => contentPrefs.set(host, "browser.content.full-zoom", zoom, null,
                                                      { handleCompletion: resolve, handleError: resolve }));
      }
    }
    if (zooms.length) {
      done.push("site zoom");
    }
    // The global proxy (HTTP and SOCKS; an HTTPS proxy needs a PAC file in Firefox).
    const proxy = s["network.proxy"];
    if (proxy?.mode == "system") {
      set("network.proxy.type", 5, "proxy");
    } else if (proxy?.mode == "manual" && proxy.host && proxy.type != "https") {
      set("network.proxy.type", 1, "proxy");
      if (proxy.type == "socks5") {
        set("network.proxy.socks", proxy.host);
        set("network.proxy.socks_port", parseInt(proxy.port, 10) || 1080);
        set("network.proxy.socks_version", 5);
        set("network.proxy.socks_remote_dns", true);
      } else {
        set("network.proxy.http", proxy.host);
        set("network.proxy.http_port", parseInt(proxy.port, 10) || 8080);
        set("network.proxy.share_proxy_settings", true);
        set("network.proxy.ssl", proxy.host);
        set("network.proxy.ssl_port", parseInt(proxy.port, 10) || 8080);
      }
    }
    return done.length ? done.join(", ") : "nothing to change";
  },
};
