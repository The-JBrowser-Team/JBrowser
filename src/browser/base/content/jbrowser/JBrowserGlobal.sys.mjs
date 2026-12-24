/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

// JBrowser's process-wide services: they run once in the parent process, whatever windows are open (a window's own
// scripts stop when it closes, so anything Firefox calls back later lives here).
//   JBProxies      each space can have its own proxy: a channel filter routes every request by the space
//                  (container) it comes from. Proxy passwords are kept in the password manager.
//   JBDownloads    download protection, as in JBrowser 2: files that can run programs need a "keep or delete"
//                  decision (standard), are deleted straight away (strict), or nothing (off)
//   JBUserScripts  user scripts and styles for chosen sites and spaces (JBrowser 2's format), handed to every
//                  content process; JBUserScriptsChild.sys.mjs runs them in the pages
//   JBUpdates      asks GitHub once a day whether there's a newer JBrowser
//   JBNewCard      about:newcard, JBrowser's new card page, in place of Firefox's new tab page
// main.js calls JBrowserGlobal.init() from every window; only the first call does anything.

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AboutNewTab: "resource:///modules/AboutNewTab.sys.mjs",
  DownloadIntegration: "resource://gre/modules/DownloadIntegration.sys.mjs",
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const SPACES_PREF = "jbrowser.spaces";

/** The spaces (spaces.js keeps the list in this pref). */
export function readSpaces() {
  try {
    const list = JSON.parse(Services.prefs.getStringPref(SPACES_PREF, "[]"));
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

// ------------------------------------------------------------------------------------------------ proxies
/** JBrowser 2's proxy settings: mode inherit (the global setting) | direct | system | manual. */
export function normalizeProxy(cfg) {
  const out = { mode: "inherit", type: "http", host: "", port: 8080, username: "" };
  if (cfg && typeof cfg == "object") {
    for (const key of Object.keys(out)) {
      if (cfg[key] !== undefined && cfg[key] !== null) {
        out[key] = cfg[key];
      }
    }
  }
  out.port = parseInt(out.port, 10) || 8080;
  if (!["inherit", "direct", "system", "manual"].includes(out.mode)) {
    out.mode = "inherit";
  }
  if (!["http", "https", "socks5", "socks4"].includes(out.type)) {
    out.type = "http";
  }
  return out;
}

export function describeProxy(cfg) {
  const p = normalizeProxy(cfg);
  if (p.mode == "inherit") {
    return "";
  }
  if (p.mode == "direct") {
    return "No proxy";
  }
  if (p.mode == "system") {
    return "Windows' proxy";
  }
  return p.host ? `${p.type.toUpperCase()} ${p.host}:${p.port}` : "No proxy";
}

export const JBProxies = {
  REALM: "JBrowser space proxy",
  _byContext: new Map(),

  QueryInterface: ChromeUtils.generateQI(["nsIProtocolProxyChannelFilter"]),

  init() {
    this._pps = Cc["@mozilla.org/network/protocol-proxy-service;1"].getService(Ci.nsIProtocolProxyService);
    this._pps.registerChannelFilter(this, 0);
    Services.prefs.addObserver(SPACES_PREF, () => this.reload());
    this.reload();
  },

  async reload() {
    const map = new Map();
    for (const space of readSpaces()) {
      const p = normalizeProxy(space.proxy);
      if (p.mode == "inherit" || (p.mode == "manual" && !p.host)) {
        continue;
      }
      p.password = p.mode == "manual" && p.username ? await this.password(p) : "";
      map.set(space.userContextId || 0, p);
    }
    this._byContext = map;
  },

  /** Called by Necko for every request: the proxy of the request's space, if it has its own. */
  applyFilter(channel, defaultProxy, callback) {
    let result = defaultProxy;
    try {
      const attrs = channel.loadInfo?.originAttributes;
      const p = attrs && !attrs.privateBrowsingId ? this._byContext.get(attrs.userContextId || 0) : null;
      if (p) {
        result = this._info(p, defaultProxy);
      }
    } catch (e) {
      console.error("JBrowser proxies", e);
    }
    callback.onProxyFilterResult(result);
  },

  _info(p, defaultProxy) {
    if (p.mode == "direct") {
      return null;
    }
    if (p.mode != "manual") {
      return defaultProxy;
    }
    const type = { socks5: "socks", socks4: "socks4", https: "https" }[p.type] || "http";
    // SOCKS: the proxy looks names up too, so DNS goes the same way as the pages.
    const flags = type.startsWith("socks") ? Ci.nsIProxyInfo.TRANSPARENT_PROXY_RESOLVES_HOST : 0;
    // No failover: when the proxy can't be reached, requests fail rather than leave without it.
    if (type == "socks" && p.username) {
      return this._pps.newProxyInfoWithAuth(type, p.host, p.port, p.username, p.password, "", "", flags, 10, null);
    }
    const auth = type == "https" && p.username ? `Basic ${btoa(`${p.username}:${p.password}`)}` : "";
    return this._pps.newProxyInfo(type, p.host, p.port, auth, "", flags, 10, null);
  },

  _origin(p) {
    return `moz-proxy://${p.host}:${p.port}`;
  },

  async _logins(p) {
    try {
      return await Services.logins.searchLoginsAsync({ origin: this._origin(p), httpRealm: this.REALM });
    } catch (e) {
      return [];
    }
  },

  async password(p) {
    return (await this._logins(p)).find(l => l.username == p.username)?.password || "";
  },

  /** Keep a space proxy's password in the password manager (never in prefs). */
  async setPassword(p, password) {
    p = normalizeProxy(p);
    for (const login of await this._logins(p)) {
      if (login.username == p.username) {
        Services.logins.removeLogin(login);
      }
    }
    if (p.username && password) {
      const login = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
      login.init(this._origin(p), null, this.REALM, p.username, password, "", "");
      await Services.logins.addLoginAsync(login);
    }
    await this.reload();
  },
};

// ------------------------------------------------------------------------------------------------ downloads
// File types that can run code on Windows when opened (JBrowser 2's services/downloads.py).
export const DANGEROUS_EXTENSIONS = new Set([
  ".exe", ".msi", ".msix", ".msixbundle", ".appx", ".appxbundle", ".bat", ".cmd", ".com", ".scr", ".pif",
  ".ps1", ".psm1", ".psd1", ".vbs", ".vbe", ".js", ".jse", ".wsf", ".wsh", ".hta", ".cpl", ".jar", ".lnk",
  ".reg", ".dll", ".sys", ".iso", ".img", ".vhd", ".vhdx", ".application", ".appref-ms", ".msp", ".gadget",
  ".inf", ".scf", ".url", ".chm", ".xll", ".msc", ".settingcontent-ms", ".library-ms", ".sh", ".py", ".pyw",
]);

export function isDangerousFile(name) {
  const clean = String(name || "").toLowerCase().replace(/[. ]+$/, "");
  const dot = clean.lastIndexOf(".");
  return dot > 0 && DANGEROUS_EXTENSIONS.has(clean.slice(dot));
}

export const JBDownloads = {
  PREF: "jbrowser.downloads.protection",
  _strict: new WeakSet(),

  get level() {
    const level = Services.prefs.getStringPref(this.PREF, "standard");
    return ["off", "standard", "strict"].includes(level) ? level : "standard";
  },

  init() {
    const integration = lazy.DownloadIntegration;
    if (!integration._jbrowserWrapped) {
      // Firefox asks this after every download, before the file gets its name: JBrowser adds its own check to
      // Firefox's. A flagged file stays a partial file, and Firefox's downloads panel offers to keep or delete it.
      const original = integration.shouldBlockForReputationCheck;
      integration.shouldBlockForReputationCheck = async download => {
        const result = await original.call(integration, download);
        if (result?.shouldBlock || this.level == "off") {
          return result;
        }
        if (isDangerousFile(PathUtils.filename(download.target.path))) {
          if (this.level == "strict") {
            this._strict.add(download);
          }
          return { shouldBlock: true, verdict: Ci.nsIApplicationReputationService.VERDICT_POTENTIALLY_UNWANTED };
        }
        return result;
      };
      integration._jbrowserWrapped = true;
    }
    // Strict: the flagged file is deleted at once; nothing to keep.
    lazy.Downloads.getList(lazy.Downloads.ALL).then(list => list.addView({
      onDownloadChanged: download => {
        if (this._strict.has(download) && download.error?.becauseBlockedByReputationCheck &&
            download.hasBlockedData) {
          this._strict.delete(download);
          download.confirmBlock().catch(e => console.error("JBrowser downloads", e));
        }
      },
    }));
    Services.prefs.addObserver(this.PREF, () => this._applyInsecure());
    this._applyInsecure();
  },

  /** Downloads over plain HTTP: Firefox's own warning, on unless protection is off. */
  _applyInsecure() {
    const want = this.level != "off";
    if (Services.prefs.getBoolPref("dom.block_download_insecure", true) != want) {
      Services.prefs.setBoolPref("dom.block_download_insecure", want);
    }
  },
};

// ------------------------------------------------------------------------------------------------ user scripts
/** A match pattern to a regular expression (JBrowser 2's services/userscripts.py): "example.com" covers the domain
 * and its sub-domains on any scheme and path; otherwise * and ? are wildcards over the whole address. */
export function patternToRegexSource(pattern) {
  const p = String(pattern || "").trim();
  if (!p || p == "*") {
    return ".*";
  }
  if (!p.includes("://") && !p.includes("/")) {
    const host = p.replace(/^[*.]+/, "").replace(/\./g, "\\.");
    return `^[a-z][a-z0-9+.\\-]*://([^/]*\\.)?${host}(:\\d+)?(/.*)?$`;
  }
  let out = "";
  for (const ch of p) {
    out += ch == "*" ? ".*" : ch == "?" ? "." : ch.replace(/[\\^$.|+()[\]{}]/g, "\\$&");
  }
  return `^${out}$`;
}

export function newScriptId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, "0")).join("");
}

/** A user script in JBrowser 2's format (every field present). */
export function normalizeScript(s) {
  return {
    name: String(s?.name || "Untitled"),
    kind: s?.kind == "css" ? "css" : "js",
    code: String(s?.code || ""),
    matches: Array.isArray(s?.matches) && s.matches.length ? s.matches.map(String) : ["*"],
    spaces: Array.isArray(s?.spaces) ? s.spaces.map(String) : [],
    run_at: ["start", "ready", "idle"].includes(s?.run_at) ? s.run_at : "ready",
    enabled: s?.enabled !== false,
    all_frames: !!s?.all_frames,
    id: String(s?.id || newScriptId()),
    updated: Number(s?.updated) || Date.now() / 1000,
  };
}

export const JBUserScripts = {
  FILE: "jbrowser-userscripts.json",
  KEY: "jbrowser:userscripts",
  TOPIC: "jbrowser-userscripts-changed",
  _list: [],
  _loaded: null,

  get path() {
    return PathUtils.join(PathUtils.profileDir, this.FILE);
  },

  init() {
    ChromeUtils.registerWindowActor("JBUserScripts", {
      child: {
        esModuleURI: "chrome://browser/content/jbrowser/JBUserScriptsChild.sys.mjs",
        events: {
          DOMDocElementInserted: { capture: true },
          DOMContentLoaded: {},
          load: { mozSystemGroup: true, capture: true },
        },
      },
      allFrames: true,
      matches: ["http://*/*", "https://*/*", "file:///*"],
      messageManagerGroups: ["browsers"],
    });
    Services.prefs.addObserver(SPACES_PREF, () => this._publish());
    this.ready();
  },

  ready() {
    this._loaded ||= IOUtils.readJSON(this.path).then(
      list => (this._list = Array.isArray(list) ? list.map(normalizeScript) : []),
      () => (this._list = [])
    ).then(() => this._publish());
    return this._loaded;
  },

  async list() {
    await this.ready();
    return this._list.map(s => ({ ...s, matches: [...s.matches], spaces: [...s.spaces] }));
  },

  async save(list) {
    await this.ready();
    this._list = list.map(normalizeScript);
    await IOUtils.writeJSON(this.path, this._list, { tmpPath: `${this.path}.tmp` });
    this._publish();
    Services.obs.notifyObservers(null, this.TOPIC);
  },

  async upsert(script) {
    const list = await this.list();
    const s = normalizeScript({ ...script, updated: Date.now() / 1000 });
    const at = list.findIndex(x => x.id == s.id);
    if (at < 0) {
      list.push(s);
    } else {
      list[at] = s;
    }
    await this.save(list);
    return s;
  },

  async remove(id) {
    await this.save((await this.list()).filter(s => s.id != id));
  },

  /** Hand the enabled scripts to every content process, with their sites as regular expressions and their spaces
   * as container ids. */
  _publish() {
    const spaces = readSpaces();
    const contextOf = id => spaces.find(s => s.id == id)?.userContextId ?? (id == "home" ? 0 : undefined);
    const payload = this._list.filter(s => s.enabled && s.code.trim()).map(s => ({
      id: s.id,
      key: `${s.id}:${s.updated}`,
      name: s.name,
      kind: s.kind,
      code: s.code,
      regexes: s.matches.map(patternToRegexSource),
      contexts: s.spaces.length ? s.spaces.map(contextOf).filter(c => c !== undefined) : null,
      runAt: s.run_at,
      allFrames: s.all_frames,
    }));
    Services.ppmm.sharedData.set(this.KEY, payload);
    Services.ppmm.sharedData.flush();
  },
};

// ------------------------------------------------------------------------------------------------ updates
// Once a day JBrowser asks GitHub for its newest release. A newer one shows as a button in the sidebar and in
// Settings, which opens the download page; nothing is downloaded or installed by itself.
export const JBUpdates = {
  PREF: "jbrowser.updates.check",
  KNOWN: "jbrowser.updates.known", // the newest version seen, so the button is there from the start next time
  TOPIC: "jbrowser-update",
  PAGE: "https://jbrowser.app/download/",
  DAY: 86400,
  state: "idle", // idle | checking | current | available | failed
  version: "",

  init() {
    this._found(Services.prefs.getStringPref(this.KNOWN, ""));
    Cc["@mozilla.org/updates/timer-manager;1"].getService(Ci.nsIUpdateTimerManager)
      .registerTimer("jbrowser-update-check", { notify: () => {
        if (Services.prefs.getBoolPref(this.PREF, true)) {
          this.check();
        }
      } }, this.DAY);
  },

  _set(state) {
    this.state = state;
    Services.obs.notifyObservers(null, this.TOPIC, state);
  },

  /** Take note of a release; true if it's newer than this JBrowser. */
  _found(version) {
    const newer = /^\d+(\.\d+){1,3}$/.test(version) &&
      Services.vc.compare(version, Services.prefs.getStringPref("jbrowser.version", "0")) > 0;
    this.version = newer ? version : "";
    this._set(newer ? "available" : "idle");
    return newer;
  },

  async check() {
    if (this.state == "checking") {
      return this.state;
    }
    this._set("checking");
    const stop = new AbortController(); // (AbortSignal.timeout needs a window)
    const timer = lazy.setTimeout(() => stop.abort(), 20000);
    try {
      const response = await fetch(Services.prefs.getStringPref("jbrowser.updates.url"), {
        credentials: "omit", cache: "no-store", headers: { Accept: "application/vnd.github+json" },
        signal: stop.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const release = await response.json();
      const version = String(release.tag_name || "").replace(/^v/, "");
      Services.prefs.setStringPref(this.KNOWN, version);
      if (release.draft || release.prerelease || !this._found(version)) {
        this._set("current");
      }
    } catch (e) {
      console.warn("JBrowser updates", e);
      this._set(this.version ? "available" : "failed");
    } finally {
      lazy.clearTimeout(timer);
    }
    return this.state;
  },
};

// ------------------------------------------------------------------------------------------------ the new card page
// about:newcard is a small page of JBrowser's own (newcard.html), loaded in the parent process: it opens at once and
// needs no process of its own. Firefox's new tab page (Activity Stream, with its feeds, its preloaded copy and its
// content process) never starts.
export const JBNewCard = {
  URL: "about:newcard",
  PAGE: "chrome://browser/content/jbrowser/newcard.html",
  QueryInterface: ChromeUtils.generateQI(["nsIAboutModule", "nsIFactory"]),

  init() {
    // Incognito windows open about:privatebrowsing: the same page there.
    const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
    for (const [what, id] of [["newcard", "{6f0f2b52-8a0c-4a57-9c1e-2f7f5b1f4e53}"],
                              ["privatebrowsing", "{0c5f1f0e-7e0d-4a35-8d2f-6f6a3c0b9d11}"]]) {
      registrar.registerFactory(Components.ID(id), "JBrowser new card page",
                                `@mozilla.org/network/protocol/about;1?what=${what}`, this);
    }
    lazy.AboutNewTab.onBrowserReady = async () => {};
    lazy.AboutNewTab.newTabURL = this.URL;
    // An extension that had its own new tab page is gone: back to JBrowser's.
    Services.obs.addObserver(() => {
      if (!lazy.AboutNewTab.newTabURLOverridden) {
        lazy.AboutNewTab.newTabURL = this.URL;
      }
    }, "newtab-url-changed");
  },

  createInstance(iid) {
    return this.QueryInterface(iid);
  },

  newChannel(uri, loadInfo) {
    const channel = Services.io.newChannelFromURIWithLoadInfo(Services.io.newURI(this.PAGE), loadInfo);
    channel.originalURI = uri;
    return channel;
  },

  getURIFlags() {
    return Ci.nsIAboutModule.ALLOW_SCRIPT | Ci.nsIAboutModule.IS_SECURE_CHROME_UI;
  },

  getChromeURI() {
    return Services.io.newURI(this.PAGE);
  },
};

// ------------------------------------------------------------------------------------------------ start
export const JBrowserGlobal = {
  _started: false,

  init() {
    if (this._started) {
      return;
    }
    this._started = true;
    for (const [name, service] of [["new card page", JBNewCard], ["proxies", JBProxies],
                                   ["downloads", JBDownloads], ["user scripts", JBUserScripts],
                                   ["updates", JBUpdates]]) {
      try {
        service.init();
      } catch (e) {
        console.error(`JBrowser ${name}`, e);
      }
    }
  },
};
