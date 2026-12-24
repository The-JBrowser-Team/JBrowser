"""JBrowser's window in a headless browser, for tests and pictures: nothing shows on the screen and no input is taken.

    from ui import Browser
    with Browser(cards=["/reef", "/map"], dark=True) as b:
        b.js("JBCanvas.fit()")
        b.shot(Path("out.png"))          # what the compositor drew: glass, blur and all
        b.done()                         # fails if any of JBrowser's scripts reported an error

Pages come from a small local server (pages() below), so nothing depends on the network. Several browsers can run at
once: each has its own port and throwaway profile. JB_EXE chooses the build; with JB_TRY_UI=1 the interface files of
this repository are copied over that build's first (quicker than building, for a build from another tree).
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
sys.path.insert(0, str(HERE))
from marionette import Marionette  # noqa: E402

EXE = Path(os.environ.get("JB_EXE", r"C:\mozilla-source\firefox\obj-jbrowser\dist\bin\jbrowser.exe"))
UI = REPO / "src/browser/base/content/jbrowser"
OUT = HERE / "out"

PAGES = {
    "/reef": ("The reef at night", "#0d3b4f", "#f2efe6", "Corals open after dark. Their polyps reach out to feed, and the "
              "reef that looked like stone by day begins to move."),
    "/map": ("Walking map", "#e9e4d4", "#24361f", "Follow the ridge for two kilometres, then take the path down to the "
             "lake. The ferry leaves on the hour."),
    "/bread": ("Rye bread", "#f7f0e4", "#3a2413", "Mix the starter the evening before. In the morning it should smell of "
               "apples and hold its shape when you tilt the bowl."),
    "/stars": ("December sky", "#10142b", "#e8ecff", "The Geminids peak in the middle of the month. Look east after ten, "
               "and give your eyes twenty minutes."),
    "/notes": ("Notes", "#fffdf5", "#222222", "Call the framer. Return the library books. Ask about the blue one."),
    "/shop": ("Tile samples", "#ffffff", "#1d1d1f", "Glazed, matt, terracotta. Samples are free, and you can keep them."),
}


class _Pages(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        path = self.path.split("?")[0]
        if path == "/favicon.ico":
            self.send_response(404)
            self.end_headers()
            return
        if path == "/release":                              # what GitHub answers about the newest release
            body = b'{"tag_name": "v9.9.9", "draft": false, "prerelease": false}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/pulse":
            body = b"<!doctype html><script>let n=0;(function f(){document.documentElement.style.background=n++%2?'#777':'#787878';requestAnimationFrame(f)})()</script>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        title, paper, ink, text = PAGES.get(path, ("Page " + path.strip("/"), "#ffffff", "#222222", "A page."))
        rows = "".join(f"<p>{text}</p>" for _ in range(14))
        icon = f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' rx='4' fill='{ink}'/>" \
               f"<circle cx='8' cy='8' r='4' fill='{paper}'/></svg>".replace("#", "%23").replace("<", "%3C").replace(">", "%3E")
        body = f"""<!doctype html><meta charset=utf-8><title>{title}</title><link rel=icon href="data:image/svg+xml,{icon}">
<style>body{{margin:0;background:{paper};color:{ink};font:18px/1.6 Georgia,serif}}main{{max-width:36em;margin:auto;padding:6vh 32px}}
h1{{font-size:44px;line-height:1.1}}video,#v{{width:300px;height:170px;background:#345}}</style>
<main><h1>{title}</h1><div id=v></div>{rows}</main>""".encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args) -> None:
        pass


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def install_ui() -> None:
    """Copy this repository's interface files over the build's (only for a build that isn't made from the tree)."""
    target = EXE.parent / "browser/chrome/browser/content/browser/jbrowser"
    shutil.copytree(UI, target, dirs_exist_ok=True)


def default_prefs() -> dict:
    """JBrowser's own defaults (for a build that doesn't have the newest ones yet)."""
    text = (REPO / "src/browser/app/profile/jbrowser.js").read_text(encoding="utf-8")
    found = re.findall(r'^pref\("([^"]+)",\s*(".*?"|true|false|-?\d+)\);', text, re.M)
    return {name: json.loads(value) for name, value in found}


class Browser:
    TEST_PREFS = {
        "jbrowser.updates.check": False,
        "browser.startup.page": 0, "app.update.disabledForTesting": True, "browser.sessionstore.resume_from_crash": False,
        "extensions.installDistroAddons": False, "jbrowser.welcome.done": True, "browser.shell.checkDefaultBrowser": False,
        "datareporting.policy.dataSubmissionPolicyBypassNotification": True, "network.trr.mode": 5,
        "browser.safebrowsing.downloads.remote.enabled": False, "dom.security.https_first": False,
        "jbrowser.material": "solid",
        # Whole frames in the pictures, not only the part that changed.
        "gfx.webrender.max-partial-present-rects": 0, "gfx.webrender.compositor": False,
        # The blur is off by default without a graphics card.
        "layout.css.backdrop-filter.force-enabled": True,
    }

    def __init__(self, cards=("/reef",), dark=True, size=(1440, 900), prefs=None, still=False, profile=None):
        self.cards, self.dark, self.size, self.still = list(cards), dark, size, still
        self.extra = dict(prefs or {})
        self.profile = Path(profile) if profile else None
        self.keep = bool(profile)

    def __enter__(self) -> "Browser":
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), _Pages)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"
        self.start()
        return self

    def start(self) -> None:
        port = _free_port()
        if not self.profile:
            self.profile = Path(tempfile.mkdtemp(prefix="jb-ui-"))
        self.profile.mkdir(parents=True, exist_ok=True)
        prefs = dict(default_prefs() if os.environ.get("JB_TRY_UI") else {})
        prefs.update(self.TEST_PREFS)
        prefs.update({"marionette.port": port, "ui.systemUsesDarkTheme": int(self.dark),
                      "ui.prefersReducedMotion": int(self.still)})
        prefs.update(self.extra)
        (self.profile / "user.js").write_text("".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});\n"
                                                      for k, v in prefs.items()), encoding="utf-8")
        env = dict(os.environ, MOZ_HEADLESS="1", MOZ_HEADLESS_WIDTH=str(self.size[0]), MOZ_HEADLESS_HEIGHT=str(self.size[1]))
        urls = [u if "://" in u or u.startswith("about:") else self.base + u for u in self.cards]
        self.started = time.perf_counter()
        self.proc = subprocess.Popen([str(EXE), "-headless", "-no-remote", "-purgecaches", "-profile", str(self.profile),
                                      "-marionette", "-remote-allow-system-access", *urls], env=env)
        self.m = Marionette(port=port)
        self.m.send("WebDriver:NewSession", {})
        self.m.send("Marionette:SetContext", {"value": "chrome"})
        self.m.send("WebDriver:SetTimeouts", {"script": 30000})
        self.until("typeof JBSidebar != 'undefined' && JBSpaces.active && JBCanvas.active && "
                   "document.querySelector('.jb-space-button') && JBCanvas._cards.size > 0")
        self.js(f"window.resizeTo({self.size[0]}, {self.size[1]})")
        self.settle()

    def __exit__(self, *_exc) -> None:
        self.stop()
        self.server.shutdown()
        if not self.keep:
            shutil.rmtree(self.profile, ignore_errors=True)

    def stop(self) -> None:
        try:
            self.m.quit()
        except Exception:
            pass
        try:
            self.proc.wait(20)
        except subprocess.TimeoutExpired:
            self.proc.kill()      # started here, by its own handle

    # ---------------------------------------------------------------- talking to the window
    def js(self, body: str, *args):
        """Run statements in the browser window; ``return`` gives a value back."""
        return self.m.send("WebDriver:ExecuteScript", {"script": body, "args": list(args)}).get("value")

    def ajs(self, body: str, *args):
        """The same, in an async function (await works)."""
        value = self.m.send("WebDriver:ExecuteAsyncScript", {"script": f"""
            const done = arguments[arguments.length - 1], args = [...arguments].slice(0, -1);
            (async () => {{ {body} }})().then(v => done({{ ok: v ?? null }}), e => done({{ error: String(e) + "\\n" + (e.stack || "") }}));
        """, "args": list(args)}).get("value")
        if "error" in value:
            raise RuntimeError(value["error"])
        return value["ok"]

    def until(self, condition: str, limit: float = 45.0):
        end = time.time() + limit
        while time.time() < end:
            try:
                value = self.js(f"return ({condition})")
                if value:
                    return value
            except Exception:
                pass
            time.sleep(0.05)
        try:                                                     # what it looks like instead
            state = self.js("""return JSON.stringify({ cards: gBrowser.tabs.map(t => [t.label, t.linkedBrowser.currentURI?.spec,
                t.linkedBrowser.remoteType, t.selected, t.hasAttribute("busy")]), toolbar: JBLazy.isOpen, field: JBLazy.input?.value,
                page: (d => d && [d.readyState, d.title, d.body?.childElementCount ?? d.documentElement?.childElementCount])(gBrowser.selectedBrowser.contentDocument),
                loading: gBrowser.selectedBrowser.webProgress?.isLoadingDocument,
                errors: Services.console.getMessageArray().map(m => String(m.message)).filter(m => m.includes("rror")).slice(-6).map(m => m.slice(0, 300)) })""")
        except Exception as e:
            state = repr(e)
        raise AssertionError(f"never true: {condition}\n{state}")

    def settle(self, limit: float = 8.0) -> None:
        """Pages loaded, timers run, and nothing moving any more (the loading light aside)."""
        self.ajs("""
            const end = Date.now() + args[0] * 1000;
            const sleep = ms => new Promise(r => setTimeout(r, ms));
            await sleep(60);
            while (Date.now() < end) {
              const busy = gBrowser.visibleTabs.some(t => t.hasAttribute("busy"));
              const moving = document.getAnimations().some(a => a.playState == "running" && a.effect?.getComputedTiming().iterations != Infinity);
              if (!busy && !moving) { await sleep(80); return true; }
              await sleep(30);
            }
            return false;
        """, limit)

    def key(self, key: str, *mods: str) -> None:
        """Press a key as the window would get it (synthesised in the page, not on the keyboard)."""
        self.js("""
            const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
            tip.beginInputTransactionForTests(window);
            const [key, ...mods] = arguments;
            const held = mods.map(m => new KeyboardEvent("", { key: m }));
            held.forEach(e => tip.keydown(e));
            const shiftDigits = { "1": "Digit1", "2": "Digit2", "3": "Digit3" };
            const code = /^[a-z]$/i.test(key) ? "Key" + key.toUpperCase() : /^\\d$/.test(key) ? "Digit" + key : "";
            const e = new KeyboardEvent("", { key, code });
            tip.keydown(e); tip.keyup(e);
            held.reverse().forEach(e => tip.keyup(e));
        """, key, *mods)

    def mouse(self, kind: str, x: float, y: float, button: int = 0, clicks: int = 1) -> None:
        """mousemove, mousedown, mouseup or contextmenu at a place in the window (synthesised, the pointer stays put)."""
        buttons = 1 if kind in ("mousedown",) or (kind == "mousemove" and getattr(self, "_held", False)) else 0
        if kind == "mousedown":
            self._held = True
        if kind == "mouseup":
            self._held = False
        self.js("const [k, x, y, b, c, bs] = arguments;"
                "window.synthesizeMouseEvent(k, x, y, { button: b, buttons: bs, clickCount: c }, { isDOMEventSynthesized: true });",
                kind, x, y, button, clicks, buttons)

    def click(self, x: float, y: float) -> None:
        self.mouse("mousemove", x, y)
        self.mouse("mousedown", x, y)
        self.mouse("mouseup", x, y)

    def drag(self, start, end, steps: int = 8, hold=None) -> None:
        self.mouse("mousemove", *start)
        self.mouse("mousedown", *start)
        for i in range(1, steps + 1):
            self.mouse("mousemove", start[0] + (end[0] - start[0]) * i / steps, start[1] + (end[1] - start[1]) * i / steps)
            time.sleep(0.02)
        if hold:
            hold()
        self.mouse("mouseup", *end)

    def rect(self, selector: str):
        return self.js("const r = document.querySelector(arguments[0])?.getBoundingClientRect();"
                       "return r ? [r.x, r.y, r.width, r.height] : null", selector)

    def cards_now(self):
        """[title, left, top, width, height] of every card on the canvas."""
        return self.js("return [...JBCanvas._cards].map(([p, t]) => { const r = p.getBoundingClientRect();"
                       "return [t.label, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })")

    # ---------------------------------------------------------------- pictures and errors
    def frames(self, body: str = "", hold: int = 260) -> list[bytes]:
        """What the compositor drew while ``body`` ran and for ``hold`` ms after it, as PNGs (upside down).

        The recorder keeps a frame only when a web page repainted, and in it only what changed: so a 3 px page that
        never stops repainting sits in the corner, and an unseen layer over the window changes all the time. Some
        frames still hold a part only; without ``body`` the fullest of the last ones is given."""
        data = self.ajs(f"""
            const u = window.windowUtils;
            let pulse = document.getElementById("jb-test-pulse");
            if (!pulse) {{
              pulse = document.createXULElement("browser");
              pulse.id = "jb-test-pulse";
              pulse.setAttribute("type", "content");
              pulse.setAttribute("remote", "true");
              pulse.style.cssText = "position:fixed;right:0;bottom:0;width:3px;height:3px;z-index:99998;pointer-events:none";
              document.documentElement.append(pulse);
              pulse.fixupAndLoadURIString("{self.base}/pulse", {{ triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }});
              pulse.docShellIsActive = true;
              await new Promise(r => setTimeout(r, 500));
            }}
            // Not the pattern that marks a browser under remote control.
            document.documentElement.removeAttribute("remotecontrol");
            u.startCompositionRecording();
            const dot = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
            dot.style.cssText = "position:fixed;inset:0;z-index:99999;pointer-events:none";
            document.documentElement.append(dot);
            let on = true;
            const tick = n => {{ dot.style.backgroundColor = n % 2 ? "rgba(255,255,255,.004)" : "rgba(0,0,0,.004)"; on && requestAnimationFrame(() => tick(n + 1)); }};
            tick(0);
            await (async () => {{ {body} }})();
            await new Promise(r => setTimeout(r, {hold}));
            on = false;
            const {{ frames }} = await u.stopCompositionRecording(false);
            dot.remove();
            return ({'frames.map(f => f.dataUri)' if body else '[frames.slice(-12).map(f => f.dataUri).reduce((a, b) => (b.length >= a.length * 0.98 ? b : a), "")]'});
        """)
        return [base64.b64decode(d.split(",", 1)[1]) for d in data]

    def shot(self, out: Path, scale: float = 1.0) -> Path:
        from PyQt6.QtCore import Qt
        from PyQt6.QtGui import QImage
        out = Path(out)
        out.parent.mkdir(parents=True, exist_ok=True)
        im = QImage.fromData(self.frames()[-1]).mirrored(False, True)
        if scale != 1:
            im = im.scaledToWidth(round(im.width() * scale), Qt.TransformationMode.SmoothTransformation)
        im.save(str(out))
        return out

    def errors(self) -> list[str]:
        """What went wrong in JBrowser's own files since the start."""
        return self.js("""
            const out = [];
            for (const m of Services.console.getMessageArray()) {
              if (m instanceof Ci.nsIScriptError && !(m.flags & Ci.nsIScriptError.warningFlag) &&
                  /content\\/jbrowser\\//.test(m.sourceName + m.message)) {
                out.push(`${m.sourceName.split("/").pop()}:${m.lineNumber} ${m.errorMessage}`);
              }
            }
            const storage = Cc["@mozilla.org/consoleAPI-storage;1"].getService(Ci.nsIConsoleAPIStorage);
            for (const e of storage.getEvents()) {
              if (e.level == "error" && /jbrowser/i.test((e.filename || "") + e.arguments.map(String).join(" "))) {
                out.push(`console: ${e.arguments.map(a => a?.stack ? `${a} ${a.stack}` : String(a)).join(" ")}`);
              }
            }
            return [...new Set(out)];
        """)


class Checks:
    """Named checks, told as they run; ``finish`` gives the exit code."""

    def __init__(self, name: str) -> None:
        self.name, self.failed, self.passed = name, [], 0

    def __call__(self, what: str, ok, detail="") -> bool:
        if ok:
            self.passed += 1
        else:
            self.failed.append(what)
        print(f"{'ok  ' if ok else 'FAIL'} {what}{f'  [{detail}]' if detail != '' and not ok else ''}", flush=True)
        return bool(ok)

    def finish(self, browser: Browser | None = None) -> int:
        if browser:
            errors = browser.errors()
            self("no errors from JBrowser's scripts", not errors, "; ".join(errors)[:1500])
        print(f"{self.name}: {self.passed} passed, {len(self.failed)} failed" + (f": {', '.join(self.failed)}" if self.failed else ""))
        return 1 if self.failed else 0
