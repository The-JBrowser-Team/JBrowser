"""Photograph the real app for the website's home page, then convert the pictures for the site.

Runs JBrowser from source with a throw-away profile in a 1600 x 1000 window, and captures that window from the
screen at the display's full resolution. JBrowser gets a plain wallpaper for the run (JBROWSER_WALLPAPER), so the
Frosted look never shows the PC's own. The pictures go to ``site/static/img/shots/`` as WebP, 640, 1180 and 1771 px
wide; ``SHOTS`` in tools/build_site.py lists them with their captions.

    .\\.venv\\Scripts\\python.exe tools\\site_screenshots.py

It takes about a minute and a half and loads real web pages. Leave the mouse and keyboard alone meanwhile: the
window is kept in front of everything while it is photographed. If something else comes to the front, the run stops.
Windows only. The PNG originals are kept in ``%TEMP%\\jbrowser-shots``.
"""
from __future__ import annotations

import ctypes
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(tempfile.gettempdir()) / "jbrowser-shots"
DEST = ROOT / "site" / "static" / "img" / "shots"
W, H = 1600, 1000                      # window size (logical pixels)
NAMES = ("home", "lazy-toolbar", "thirds", "site-info", "stack", "reading", "home-light", "gallery", "incognito")

HOME = ["https://www.openstreetmap.org/#map=13/-33.8600/151.2100", "https://en.wikipedia.org/wiki/Aurora",
        "https://github.com/The-JBrowser-Team/JBrowser", "https://developer.mozilla.org/en-US/"]
WORK = ["https://docs.python.org/3/", "https://www.python.org/"]
OTHER = ["https://en.wikipedia.org/wiki/Great_Barrier_Reef"]
READING = "https://en.wikipedia.org/wiki/Coral_reef"       # an article that opens with text (reading mode)
INCOGNITO = ["https://en.wikipedia.org/wiki/Milky_Way", "https://www.openstreetmap.org/#map=5/64.5/17.0"]
FAVOURITES = [("https://github.com/", "GitHub"), ("https://en.wikipedia.org/", "Wikipedia"),
              ("https://developer.mozilla.org/", "MDN"), ("https://www.openstreetmap.org/", "OpenStreetMap")]

# The wallpapers: (top-left colour, bottom-right colour, [((x, y), colour, alpha, radius)]).
WALLPAPERS = {
    "dark": ("#20283a", "#1d3038", [((0.18, 0.2), "#34528f", 0.75, 0.6), ((0.88, 0.85), "#2a5a5c", 0.6, 0.55)]),
    "light": ("#dde5f1", "#e6edf0", [((0.18, 0.2), "#b7cbf2", 0.8, 0.6), ((0.88, 0.85), "#c9e2da", 0.7, 0.55)]),
}

# ------------------------------------------------------------------------------ Win32 helpers
def _user32():
    u = ctypes.windll.user32
    u.GetForegroundWindow.restype = ctypes.c_void_p
    return u


def _hwnd(w) -> ctypes.c_void_p:
    return ctypes.c_void_p(int(w.winId()))


def topmost(w, on: bool = True) -> None:
    """Keep ``w`` above other applications' windows (HWND_TOPMOST), without activating it."""
    _user32().SetWindowPos(_hwnd(w), ctypes.c_void_p(-1 if on else -2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010)


def to_front(w) -> None:
    """Make ``w`` the active window, so it is photographed with its active look."""
    u = _user32()
    fg = u.GetForegroundWindow()
    fg_thread = u.GetWindowThreadProcessId(ctypes.c_void_p(fg), None) if fg else 0
    me = ctypes.windll.kernel32.GetCurrentThreadId()
    attached = bool(fg_thread and fg_thread != me and u.AttachThreadInput(me, fg_thread, True))
    u.SetForegroundWindow(_hwnd(w))
    u.BringWindowToTop(_hwnd(w))
    if attached:
        u.AttachThreadInput(me, fg_thread, False)
    w.activateWindow()


def is_front(w) -> bool:
    return int(_user32().GetForegroundWindow() or 0) == int(w.winId())


# ------------------------------------------------------------------------------ the capture run
def capture() -> None:
    """Runs inside JBrowser's process: schedules the steps once the window is up."""
    from PyQt6.QtCore import QEventLoop, QPointF, QRect, QRectF, QTimer, QUrl
    from PyQt6.QtGui import QColor, QImage, QLinearGradient, QPainter, QRadialGradient
    from PyQt6.QtWebEngineWidgets import QWebEngineView
    from PyQt6.QtWidgets import QApplication

    from jbrowser.ui.frost import frost

    def paint_wallpaper(p: QPainter, r: QRectF, key: str) -> None:
        a, b, blobs = WALLPAPERS[key]
        w, h = r.width(), r.height()
        lg = QLinearGradient(0, 0, w, h)
        lg.setColorAt(0, QColor(a))
        lg.setColorAt(1, QColor(b))
        p.fillRect(r, lg)
        for (fx, fy), col, alpha, radius in blobs:
            rg = QRadialGradient(QPointF(w * fx, h * fy), max(w, h) * radius)
            c0, c1 = QColor(col), QColor(col)
            c0.setAlphaF(alpha)
            c1.setAlphaF(0)
            rg.setColorAt(0, c0)
            rg.setColorAt(1, c1)
            p.fillRect(r, rg)

    made: set[str] = set()

    def use_wallpaper(key: str) -> None:
        """What the Frosted look is made from during the run."""
        path = SHOTS / f"wallpaper-{key}.png"
        if key not in made:                                  # fresh each run
            made.add(key)
            img = QImage(1920, 1080, QImage.Format.Format_RGB32)
            p = QPainter(img)
            paint_wallpaper(p, QRectF(img.rect()), key)
            p.end()
            img.save(str(path))
        os.environ["JBROWSER_WALLPAPER"] = str(path)
        frost().check()

    app = QApplication.instance()
    win = next(w for w in app.topLevelWidgets() if type(w).__name__ == "MainWindow")
    ctx, ui, st = win.ctx, win.ui, win.ctx.state
    s = ctx.settings
    screen = app.primaryScreen().geometry()
    home, work, other = st.spaces[0], st.spaces[1], st.spaces[2]
    x0, y0 = screen.x() + (screen.width() - W) // 2, screen.y() + (screen.height() - H) // 2

    def wait(ms: int) -> None:
        loop = QEventLoop()
        QTimer.singleShot(ms, loop.quit)
        loop.exec()

    def quiet_pages() -> None:
        """Take Wikipedia's donation appeal out of the pictures (it fills the page in November and December)."""
        for view in win.findChildren(QWebEngineView):
            if "wikipedia.org" in view.url().host():
                view.page().runJavaScript("document.querySelectorAll('#siteNotice, #centralNotice').forEach(e => e.remove())")

    quiet = QTimer(win)
    quiet.timeout.connect(quiet_pages)
    quiet.start(400)

    def cap(name: str, keep_focus: bool = False, popup: bool = False) -> None:
        from jbrowser.ui.card import StatusBubble
        for b in win.findChildren(StatusBubble):            # the pointer may rest on a link
            b.hide()
        if not keep_focus and win._onboarding is None and win.stack.current() is not None:
            win.stack.current().setFocus()                  # no focus rings inside pages
        wait(350)
        for b in win.findChildren(StatusBubble):
            b.hide()
        if not popup and not is_front(win):                 # never photograph anybody else's window
            front()
            wait(400)
        if not popup and not is_front(win):
            print(f"  {name}: another window is in front, stopping", flush=True)
            os._exit(4)
        g = win.frameGeometry()
        pm = app.primaryScreen().grabWindow(0, g.x(), g.y(), g.width(), g.height())
        pm.save(str(SHOTS / f"{name}.png"))
        print(f"  {name}: {pm.width()} x {pm.height()}", flush=True)
    def canvas(space):
        return win.stack.canvas(space.id)

    def halves(space, first: int = 0) -> None:
        for t in space.tabs:
            t.update(width=0.5)
        st.set_active_tab(space.tabs[first].id)
        canvas(space).scroll_to(0, animated=False)

    def front() -> None:
        topmost(win)
        to_front(win)

    def ensure_lists() -> None:
        """The privacy shot needs the real filter lists: download them first if the profile has none."""
        if ctx.privacy.filters is None:
            print("  downloading the filter lists...", flush=True)
            ctx.privacy.update_blocklist(manual=False)
            for _ in range(120):                              # up to a minute
                wait(500)
                if ctx.privacy.filters is not None:
                    break
        print(f"  filter engine: {ctx.privacy.filters.network_count if ctx.privacy.filters else 0} rules", flush=True)

    def setup() -> None:
        ensure_lists()
        win.lazy.close_overlay()
        use_wallpaper("dark")
        for key, value in (("appearance.theme", "dark"), ("appearance.material", "frosted"),
                           ("appearance.tint", "none"), ("appearance.favorites_bar", False)):
            s.set(key, value)
        win.showNormal()
        win.setGeometry(QRect(x0, y0, W, H))
        for space, urls in ((home, HOME), (work, WORK), (other, OTHER)):
            for u in urls:
                ui.open_url(QUrl(u), "new", space_id=space.id)

    def snapshots() -> None:
        c = canvas(home)
        for tid in c.visible_tab_ids():
            if tid in c.cards:
                c.cards[tid].take_snapshot()                 # thumbnails for the Gallery

    def scroll_home_to(index: int) -> None:
        g = canvas(home).geo(home.tabs[index].id)
        canvas(home).scroll_to(max(0.0, g[0] - 12) if g else 0.0, animated=False)

    def site_info() -> None:
        ui.show_site_info_anchored()
        for w in app.topLevelWidgets():
            if w.isVisible() and w.isWindow() and w is not win:
                topmost(w)                                   # popups must sit above the topmost window

    def close_popups() -> None:
        for w in app.topLevelWidgets():
            if w.isVisible() and type(w).__name__ == "SiteInfoPopup":
                w.close()

    def split() -> None:
        st.set_active_tab(home.tabs[1].id)
        ui.split(3)
        canvas(home).scroll_to(0, animated=False)

    def lazy() -> None:
        ui.open_lazy_toolbar("new", "py")
        win.lazy.edit.deselect()
        win.lazy.edit.end(False)

    def stacked() -> None:
        """2.0: two cards stacked in a column next to a half-width card."""
        halves(home)
        st.stack_tab(home.tabs[1].id, home.tabs[0].id)
        st.set_active_tab(home.tabs[0].id)
        canvas(home).scroll_to(0, animated=False)

    def unstacked() -> None:
        for t in list(home.tabs):
            if t.stack:
                st.unstack(t.id)
        halves(home)

    def open_article() -> None:
        st.set_active_tab(home.tabs[0].id)
        ui.open_url(QUrl(READING), "new", space_id=home.id)

    def reading() -> None:
        article = next(t for t in home.tabs if t.url.startswith(READING))
        for t in home.tabs:
            t.update(width=0.62 if t is article else 0.38)
        st.set_active_tab(article.id)
        canvas(home).ensure_visible(article.id, align="left", animated=False)
        ui.set_reading(article.id, True)

    def end_reading() -> None:
        for t in list(home.tabs):
            if t.url.startswith(READING):
                ui.close_tab(t.id, remember=False)
        halves(home)

    def incognito_cards() -> None:
        win.lazy.close_overlay()
        for u in INCOGNITO:
            ui.open_url(QUrl(u), "new")

    def cleanup() -> None:
        topmost(win, False)
        win.close()

    steps = [
        (400, setup),
        (14000, lambda: ui.select_space(work.id)), (4500, lambda: ui.select_space(other.id)),
        (4000, lambda: ui.select_space(home.id)),
        (2500, lambda: [ctx.favourites.add(u, t) for u, t in FAVOURITES]),
        (500, lambda: scroll_home_to(2)), (3000, snapshots), (300, lambda: halves(home)), (2500, snapshots),
        (300, front),
        (1500, lambda: cap("home")),
        (300, lazy), (2500, lambda: cap("lazy-toolbar", keep_focus=True)), (200, win.lazy.close_overlay),
        (700, split), (3400, lambda: cap("thirds")), (200, lambda: halves(home)),
        (600, lambda: (st.set_active_tab(home.tabs[2].id), canvas(home).ensure_visible(home.tabs[2].id, animated=False))),
        (1500, site_info), (1200, lambda: cap("site-info", popup=True)), (200, close_popups),
        (600, stacked), (2600, lambda: cap("stack")), (300, unstacked),
        (300, open_article), (6000, reading), (6000, lambda: cap("reading")), (300, end_reading),
        (600, lambda: halves(home)),
        (300, lambda: (use_wallpaper("light"), s.set("appearance.theme", "light"))), (2200, front),
        (1200, lambda: cap("home-light")),
        (300, lambda: ui.toggle_gallery(True)), (2600, lambda: cap("gallery")),
        (200, lambda: win.gallery.close_gallery()),
        (600, lambda: (use_wallpaper("dark"), s.set("appearance.theme", "dark"))),
        (1500, lambda: ui.new_space(True)), (1200, incognito_cards),
        (7000, lambda: halves(st.active_space)), (600, front), (1500, lambda: cap("incognito")),
        (300, cleanup),
    ]
    def run(i: int = 0) -> None:
        if i >= len(steps):
            return
        delay, fn = steps[i]

        def go() -> None:
            try:
                fn()
            except Exception:
                traceback.print_exc()
            run(i + 1)
        QTimer.singleShot(delay, go)

    print("Capturing (about a minute and a half; please don't touch the mouse or keyboard)...", flush=True)
    run()


def run_capture(profile: Path) -> int:
    """Start JBrowser from source in this process with ``capture()`` scheduled after start-up."""
    sys.path.insert(0, str(ROOT))
    os.environ["JBROWSER_SKIP_WELCOME"] = "1"
    os.environ["JBROWSER_SKIP_UPDATES"] = "1"
    from PyQt6.QtCore import QTimer
    from PyQt6.QtWidgets import QApplication

    import jbrowser.app as app_module

    original_exec = QApplication.exec

    def exec_with_capture(*_a, **_k):
        QTimer.singleShot(1500, capture)
        return original_exec()

    QApplication.exec = exec_with_capture
    watchdog = threading.Timer(420, lambda: os._exit(3))      # never hang forever
    watchdog.daemon = True
    watchdog.start()
    return app_module.run(["jbrowser", "--profile-dir", str(profile)])


# ------------------------------------------------------------------------------ conversion
def convert() -> None:
    """PNG originals in SHOTS â†’ WebP files for the site (run in its own process)."""
    from PyQt6.QtCore import Qt
    from PyQt6.QtGui import QGuiApplication, QImage

    global _qt_app
    _qt_app = QGuiApplication(sys.argv[:1])     # image plug-ins (WebP) need an application object
    DEST.mkdir(parents=True, exist_ok=True)
    total = 0

    for name in NAMES:
        img = QImage(str(SHOTS / f"{name}.png"))
        if img.isNull():
            raise SystemExit(f"Missing screenshot: {name}.png")
        for width in (640, 1180, 1771):
            out = img.scaledToWidth(width, Qt.TransformationMode.SmoothTransformation) if width < img.width() else img
            path = DEST / f"{name}-{width}.webp"
            if not out.save(str(path), "WEBP", 86):
                raise SystemExit(f"Could not write {path}")
            total += path.stat().st_size
    print(f"Wrote {len(NAMES) * 3} files to {DEST} ({total / 1048576:.1f} MB)")

def main() -> int:
    if sys.platform != "win32":
        sys.exit("Screenshots are taken on Windows (JBrowser runs on Windows).")
    if "--convert" in sys.argv:
        convert()
        return 0
    if "--capture" in sys.argv:
        code = run_capture(Path(sys.argv[sys.argv.index("--capture") + 1]))
        sys.stdout.flush()
        os._exit(code)                  # skip interpreter teardown: Qt WebEngine is already shut down
    SHOTS.mkdir(parents=True, exist_ok=True)
    for name in NAMES:
        (SHOTS / f"{name}.png").unlink(missing_ok=True)
    profile = Path(tempfile.mkdtemp(prefix="jbrowser-shots-profile-"))
    (profile / "settings.json").write_text(json.dumps({"appearance.sounds": False, "appearance.favorites_bar": False,
                                                       "onboarding.version": 99}), encoding="utf-8")
    appdata = Path(os.environ.get("APPDATA", "")) / "JBrowser"
    for name in ("blocklist.txt", "filters.txt", "threats.txt"):     # the downloaded lists, so blocking counts
        if (appdata / name).exists():
            shutil.copy2(appdata / name, profile / name)
    code = subprocess.call([sys.executable, __file__, "--capture", str(profile)])
    shutil.rmtree(profile, ignore_errors=True)
    missing = [n for n in NAMES if not (SHOTS / f"{n}.png").exists()]
    if code != 0 or missing:
        print(f"The capture did not finish (exit code {code}).")
        return 1
    return subprocess.call([sys.executable, __file__, "--convert"])


if __name__ == "__main__":
    sys.exit(main())
