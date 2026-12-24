/* JBrowser - a spatial, privacy-focused web browser.
 * Copyright (C) 2026 The JBrowser Team. Licensed under the GNU General Public License, version 3 or later. */

// Runs JBrowser's user scripts and styles in pages (one actor per page and frame, in the content process). The
// list comes from JBUserScripts in JBrowserGlobal.sys.mjs, through shared data. As in JBrowser 2:
//   run at   start (before the page's own scripts), ready (the page is parsed), idle (everything has loaded)
//   scripts  run in the page's own world, so they can use its variables; a page's Content Security Policy
//            doesn't stop them (they're precompiled and run directly, like an extension's)
//   styles   added as the page's own style sheet

const KEY = "jbrowser:userscripts";
const PHASES = { DOMDocElementInserted: "start", DOMContentLoaded: "ready", load: "idle" };
const compiled = new Map(); // "id:updated" -> Promise of a PrecompiledScript (with .script once ready)

function compile(s) {
  let promise = compiled.get(s.key);
  if (!promise) {
    const source = `(function () {\ntry {\n${s.code}\n} catch (e) {\n` +
                   `console.error(${JSON.stringify(`[JBrowser user script: ${s.name}]`)}, e);\n}\n})();`;
    promise = ChromeUtils.compileScript(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`,
                                        { filename: `jbrowser-user-script:${s.name}` });
    promise.then(script => (promise.script = script), e => console.error("JBrowser user script", s.name, e));
    compiled.set(s.key, promise);
  }
  return promise;
}

export class JBUserScriptsChild extends JSWindowActorChild {
  handleEvent(event) {
    const phase = PHASES[event.type];
    const doc = this.document;
    if (!phase || !doc || event.target != doc) {
      return;
    }
    const scripts = Services.cpmm.sharedData.get(KEY);
    if (!scripts?.length) {
      return;
    }
    const bc = this.browsingContext;
    const context = bc.originAttributes?.userContextId || 0;
    const href = doc.documentURI;
    for (const s of scripts) {
      if (s.runAt != phase || (bc.parent && !s.allFrames) || (s.contexts && !s.contexts.includes(context))) {
        continue;
      }
      if (!s.regexes.some(r => new RegExp(r, "i").test(href))) {
        continue;
      }
      try {
        this._inject(s, phase, doc);
      } catch (e) {
        console.error("JBrowser user script", s.name, e);
      }
    }
  }

  _inject(s, phase, doc) {
    const win = this.contentWindow;
    if (s.kind == "css") {
      win.windowUtils.loadSheetUsingURIString(`data:text/css;charset=utf-8,${encodeURIComponent(s.code)}`,
                                              win.windowUtils.AUTHOR_SHEET);
      return;
    }
    const run = script => {
      if (!win.closed && this.document == doc) {
        script.executeInGlobal(win, { reportExceptions: true });
      }
    };
    const promise = compile(s);
    if (promise.script) {
      run(promise.script);
      return;
    }
    const done = promise.then(run, () => {});
    if (phase == "start") {
      // Hold the page's parser until the script is ready, so it still runs first.
      doc.blockParsing(done, { blockScriptCreated: false });
    }
  }
}
