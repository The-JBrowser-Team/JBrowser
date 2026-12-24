"""Photograph the real JBrowser for the website and the README, then convert the pictures.

Opens a packaged JBrowser with a throwaway profile in a window of 1440 x 900 at exactly twice the size (2880 x 1800
pixels), so text and map tiles land on whole pixels, and photographs it on the screen. A backdrop of our own lies behind
the window: Windows' Acrylic lets what's behind shine through, and that must never be the PC's own desktop. The pictures
go to ``site/static/img/shots/`` as WebP, 640, 1280 and 2400 px wide, with rounded corners; ``SHOTS`` in
tools/build_site.py lists them with their captions.

    .\\.venv\\Scripts\\python.exe tools\\site_screenshots.py            (a bit over a minute; add names to retake only those)

It needs Windows 11, PyQt6 (for the pictures only) and a screen of 2880 x 1800 or more, and loads real web pages. Leave
the mouse and keyboard alone meanwhile. If another window comes to the front, the run stops. JB_EXE chooses the build.
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
import winutil as W  # noqa: E402
from marionette import Marionette  # noqa: E402
from ui import Browser, _free_port  # noqa: E402

EXE = Path(os.environ.get("JB_EXE", r"C:\mozilla-source\firefox\obj-jbrowser\dist\jbrowser\jbrowser.exe"))
DEST = ROOT / "site/static/img/shots"
PNGS = Path(tempfile.gettempdir()) / "jbrowser-shots"
SCALE, WIDTH, HEIGHT = 2, 1440, 900
SIZES = (640, 1280, 2400)

MAP = "https://www.openstreetmap.org/#map=13/-33.8600/151.2100"
GUIDE = "https://en.wikivoyage.org/wiki/Sydney"
OPERA = "https://en.wikipedia.org/wiki/Sydney_Opera_House"
MDN = "https://developer.mozilla.org/en-US/"
ARTICLE = "https://en.wikipedia.org/wiki/Coral_reef"
WORK = ["https://docs.python.org/3/", "https://www.python.org/"]
OTHER = ["https://en.wikipedia.org/wiki/Great_Barrier_Reef"]
PRIVATE = ["https://en.wikipedia.org/wiki/Milky_Way", "https://www.openstreetmap.org/#map=5/64.5/17.0"]
FAVOURITES = [("https://github.com/", "GitHub"), ("https://en.wikipedia.org/", "Wikipedia"), (MDN, "MDN"),
              ("https://www.openstreetmap.org/", "OpenStreetMap")]
# Wikimedia's donation appeal (November and December) and its blinking hints.
QUIET = "#siteNotice, #centralNotice, .mw-pulsating-dot { display: none !important; }"

# The backdrop: (base colour, [(x, y, colour, radius)]), in shares of its size.
BACKDROPS = {
    "dark": ("#1b2233", [(0.15, 0.2, "#3f63b8", 0.55), (0.9, 0.85, "#2c8078", 0.5), (0.75, 0.1, "#6a4aa0", 0.4)]),
    "light": ("#dfe6f1", [(0.15, 0.2, "#a9c2f5", 0.55), (0.9, 0.85, "#b5dfd3", 0.5), (0.75, 0.1, "#d9c8f0", 0.4)]),
}


class RECT(wt.RECT):
    pass


def frame(hwnd: int) -> tuple[int, int, int, int]:
    """Where the window really is, in pixels, without its invisible resize borders: left, top, width, height."""
    r = RECT()
    ctypes.windll.dwmapi.DwmGetWindowAttribute(wt.HWND(hwnd), 9, ctypes.byref(r), ctypes.sizeof(r))
    return r.left, r.top, r.right - r.left, r.bottom - r.top


def place(hwnd: int, x: int, y: int, w: int, h: int, topmost: bool = True) -> None:
    ctypes.windll.user32.SetWindowPos(wt.HWND(hwnd), wt.HWND(-1 if topmost else -2), x, y, w, h, 0x0010)   # no activation


class Backdrop:
    """A plain picture behind the window."""

    def __init__(self, theme: str):
        from PyQt6.QtCore import QPointF, Qt
        from PyQt6.QtGui import QColor, QGuiApplication, QPainter, QRadialGradient
        from PyQt6.QtWidgets import QWidget
        base, blobs = BACKDROPS[theme]

        class Sheet(QWidget):
            def paintEvent(self, _event):
                p = QPainter(self)
                w, h = self.width(), self.height()
                p.fillRect(self.rect(), QColor(base))
                for x, y, colour, radius in blobs:
                    g = QRadialGradient(QPointF(w * x, h * y), w * radius)
                    clear = QColor(colour)
                    clear.setAlpha(0)
                    g.setColorAt(0, QColor(colour))
                    g.setColorAt(1, clear)
                    p.fillRect(self.rect(), g)
                p.end()

        self.app = QGuiApplication.instance()
        self.sheet = Sheet(None, Qt.WindowType.FramelessWindowHint | Qt.WindowType.Tool |
                           Qt.WindowType.WindowDoesNotAcceptFocus)
        self.sheet.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating)
        self.sheet.show()

    def under(self, hwnd: int) -> None:
        x, y, w, h = frame(hwnd)
        place(int(self.sheet.winId()), x - 60, y - 60, w + 120, h + 120)
        self.app.processEvents()

    def close(self) -> None:
        self.sheet.close()
        self.app.processEvents()


class Real(Browser):
    """The browser of the tests (ui.py), in a real window and with JBrowser's own settings."""

    def __init__(self, theme: str):
        super().__init__(cards=[], dark=theme == "dark")
        self.theme = theme
        self.private = False

    def start(self) -> None:
        self.profile = Path(tempfile.mkdtemp(prefix="jb-shots-"))
        port = _free_port()
        prefs = {
            "marionette.port": port, "ui.systemUsesDarkTheme": int(self.dark), "layout.css.devPixelsPerPx": str(SCALE),
            "jbrowser.welcome.done": True, "jbrowser.updates.check": False, "browser.startup.page": 0,
            "browser.sessionstore.resume_from_crash": False, "ui.prefersReducedMotion": 1,
            "datareporting.policy.dataSubmissionPolicyBypassNotification": True,
            "jbrowser.favourites": json.dumps([{"id": f"f{i}", "url": u, "title": t} for i, (u, t) in enumerate(FAVOURITES)]),
        }
        (self.profile / "user.js").write_text("".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});\n"
                                                      for k, v in prefs.items()), encoding="utf-8")
        self.proc = subprocess.Popen([str(EXE), "-no-remote", "-profile", str(self.profile), "-marionette",
                                      "-remote-allow-system-access", MAP])
        W.TEST_PIDS.add(self.proc.pid)
        self.m = Marionette(port=port)
        self.m.send("WebDriver:NewSession", {})
        self.m.send("Marionette:SetContext", {"value": "chrome"})
        self.m.send("WebDriver:SetTimeouts", {"script": 60000})
        self.until("typeof JBSidebar != 'undefined' && JBSpaces.active && JBCanvas._cards.size > 0", 40)
        self.hwnd = W.windows_of(self.proc.pid)[0]
        self.backdrop = Backdrop(self.theme)
        self.arrange()

    def arrange(self) -> None:
        """The window, in the middle of the screen, exactly WIDTH x HEIGHT to look at; the backdrop behind it."""
        w, h = WIDTH * SCALE, HEIGHT * SCALE
        sw, sh = W.user32.GetSystemMetrics(0), W.user32.GetSystemMetrics(1)
        if sw < w or sh < h:
            raise SystemExit(f"This needs a screen of {w} x {h} pixels or more.")
        x, y = (sw - w) // 2, (sh - h) // 2
        place(self.hwnd, x, y, w, h)
        time.sleep(0.4)
        ox, oy, ow, oh = W.rect(self.hwnd)                       # with the invisible borders
        fx, fy, fw, fh = frame(self.hwnd)
        place(self.hwnd, x - (fx - ox), y - (fy - oy), w + (ow - fw), h + (oh - fh))
        self.backdrop.under(self.hwnd)
        place(self.hwnd, x - (fx - ox), y - (fy - oy), w + (ow - fw), h + (oh - fh))
        W.front(self.hwnd)

    def loaded(self, limit: float = 15) -> None:
        """Every card loaded, and a moment for late pictures and map tiles."""
        time.sleep(0.8)
        self.ajs("""const end = Date.now() + args[0] * 1000;
            while (Date.now() < end && gBrowser.tabs.some(t => t.hasAttribute("busy") || t.linkedBrowser.webProgress?.isLoadingDocument)) await new Promise(r => setTimeout(r, 200));""",
                 limit)
        time.sleep(1.8)

    def photo(self, name: str) -> None:
        self.js("document.documentElement.removeAttribute('remotecontrol')")   # the mark of a browser under test
        time.sleep(0.5)
        if not W.in_front(self.proc.pid):
            W.front(self.hwnd)
            time.sleep(0.5)
        if not W.in_front(self.proc.pid):
            raise SystemExit(f"{name}: another window is in front, stopping")
        x, y, w, h = frame(self.hwnd)
        data, w, h = W.grab(x + 1, y + 1, w - 2, h - 2)          # without the window's hairline border
        W.save_png(str(PNGS / f"{name}.png"), data, w, h)
        print(f"  {name}: {w} x {h}", flush=True)

    def stop(self) -> None:
        self.backdrop.close()
        super().stop()


def scenes(b: Real, wanted: set[str]) -> None:
    halves = "for (const t of gBrowser.visibleTabs) JBCanvas.setWidth(t, 50); gBrowser.selectedTab = gBrowser.visibleTabs[0];"

    def take(name: str, before: str = "", after: str = "", wait: float = 0.6) -> None:
        if name not in wanted:
            return
        if before:
            b.js(before)
        b.loaded() if wait < 0 else time.sleep(wait)
        b.photo(name)
        if after:
            b.js(after)
            time.sleep(0.5)

    b.ajs("""const { JBUserScripts } = ChromeUtils.importESModule("chrome://browser/content/jbrowser/JBrowserGlobal.sys.mjs");
             await JBUserScripts.save([{ name: "Quiet", kind: "css", code: args[0], matches: ["wikipedia.org", "wikivoyage.org"], run_at: "start" }]);""",
          QUIET)
    b.js("for (const u of arguments[0]) JBSpaces.newCard(JBSpaces.byId('home'), u);"
         "for (const u of arguments[1]) JBSpaces.newCard(JBSpaces.byId('work'), u);"
         "for (const u of arguments[2]) JBSpaces.newCard(JBSpaces.byId('other'), u);", [GUIDE, OPERA, MDN], WORK, OTHER)
    b.js("for (const f of JBFavourites.list) JBFavourites.open(f)")     # visited once, so they have their icons
    b.loaded(20)
    b.js("for (const t of [...gBrowser.tabs]) if (t.getAttribute('jb-fav')) gBrowser.removeTab(t)")
    if "gallery" in wanted:                                      # every card seen once, for its picture
        for space in ("work", "other"):
            b.js("JBSpaces.switchTo(arguments[0])", space)
            time.sleep(1.5)
    b.js("JBSpaces.switchTo('home');" + halves)
    b.js("gBrowser.selectedTab = gBrowser.visibleTabs.at(-1)")
    time.sleep(1.2)
    b.js(halves)
    b.loaded()

    if b.theme == "light":
        take("home-light")
        take("gallery", "JBGallery.toggle()", "JBGallery.toggle()", 1.8)
        return
    take("home")
    take("stack", "const [a, c] = gBrowser.visibleTabs; JBCanvas.stack(c, a, 'below'); gBrowser.selectedTab = a;",
         "JBCanvas.leaveStack(gBrowser.visibleTabs[1]);" + halves, 2.5)
    take("thirds", "for (const t of gBrowser.visibleTabs) JBCanvas.setWidth(t, 33.33); gBrowser.selectedTab = gBrowser.visibleTabs[1];",
         halves, 2.5)
    take("lazy-toolbar", "JBLazy.open('new'); JBLazy.input.value = 'wiki'; JBLazy.input.dispatchEvent(new Event('input', { bubbles: true }));",
         "JBLazy.close()", 2.0)
    if "reading" in wanted:
        b.js("const t = JBSpaces.newCard(JBSpaces.active, arguments[0]); JBCanvas.setWidth(gBrowser.visibleTabs.at(-2), 38); JBCanvas.setWidth(t, 62); gBrowser.selectedTab = t;", ARTICLE)
        b.loaded()
        b.until("gBrowser.selectedBrowser.isArticle", 15)
        b.js("JBCommands.run('card.reader')")
        b.until("gBrowser.currentURI.spec.startsWith('about:reader')", 15)
        b.loaded(50)                                             # its pictures too
        b.photo("reading")
        b.js("gBrowser.removeTab(gBrowser.selectedTab);" + halves)
    take("settings", "openPreferences('paneJbrowser'); JBCanvas.setWidth(gBrowser.visibleTabs.at(-2), 30); JBCanvas.setWidth(gBrowser.selectedTab, 70);",
         "gBrowser.removeTab(gBrowser.selectedTab)", 2.0)
    if "incognito" in wanted:
        b.js("JBSpaces.newIncognito()")
        b.until("[...Services.wm.getEnumerator('navigator:browser')].some(w => w.JBSpaces?.privateWindow && w.JBCanvas?._cards.size)")
        time.sleep(1)
        handles = b.m.send("WebDriver:GetWindowHandles", {})
        old = b.hwnd
        b.hwnd = next(h for h in W.windows_of(b.proc.pid) if h != old)
        for handle in handles if isinstance(handles, list) else handles["value"]:
            b.m.send("WebDriver:SwitchToWindow", {"handle": handle})
            if b.js("return JBSpaces.privateWindow"):
                break
        b.arrange()
        b.js("const [u, v] = arguments[0]; openTrustedLinkIn(u, 'current'); JBSpaces.newCard(JBSpaces.active, v);", PRIVATE)
        b.loaded(20)
        b.js(halves)
        time.sleep(1.5)
        b.photo("incognito")


PASSES = {"dark": ("home", "stack", "thirds", "lazy-toolbar", "reading", "settings", "incognito"),
          "light": ("home-light", "gallery")}
NAMES = PASSES["dark"] + PASSES["light"]


def convert(names) -> None:
    from PyQt6.QtCore import QRectF, Qt
    from PyQt6.QtGui import QBrush, QImage, QPainter
    DEST.mkdir(parents=True, exist_ok=True)
    for old in DEST.glob("*.webp"):
        if old.stem.rpartition("-")[0] not in NAMES or int(old.stem.rpartition("-")[2]) not in SIZES:
            old.unlink()
    total = 0
    for name in names:
        photo = QImage(str(PNGS / f"{name}.png"))
        img = QImage(photo.size(), QImage.Format.Format_ARGB32_Premultiplied)      # round corners, clear behind them
        img.fill(Qt.GlobalColor.transparent)
        p = QPainter(img)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.setPen(Qt.PenStyle.NoPen)
        p.setBrush(QBrush(photo))
        p.drawRoundedRect(QRectF(img.rect()), 26, 26)
        p.end()
        for size in SIZES:
            path = DEST / f"{name}-{size}.webp"
            if not img.scaledToWidth(size, Qt.TransformationMode.SmoothTransformation).save(str(path), "WEBP", 88):
                raise SystemExit(f"Could not write {path}")
            total += path.stat().st_size
    print(f"Wrote {len(names) * len(SIZES)} files to {DEST} ({total / 1048576:.1f} MB)")


def main() -> int:
    from PyQt6.QtWidgets import QApplication
    app = QApplication(sys.argv[:1])
    wanted = [n for n in sys.argv[1:] if n in NAMES] or list(NAMES)
    PNGS.mkdir(parents=True, exist_ok=True)
    for theme, names in PASSES.items():
        now = {n for n in names if n in wanted}
        if now:
            with Real(theme) as b:
                scenes(b, now)
    convert(wanted)
    app.quit()
    return 0


if __name__ == "__main__":
    sys.exit(main())
