"""Checks JBrowser's interface in headless browsers, from a local server: nothing shows on the screen, the mouse and the
keyboard aren't touched, and nothing depends on the network. The groups run at the same time.

    JB_EXE=<jbrowser.exe> python tests/ui_check.py [group ...]      (all groups: about a minute)
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ui import Browser, Checks, default_prefs  # noqa: E402


def near(a, b, tolerance=2):
    return abs(a - b) <= tolerance


# ------------------------------------------------------------------------------------------------ the canvas
def canvas():
    ck = Checks("canvas")
    with Browser(cards=["/reef", "/map", "/bread"]) as b:
        cards = {c[0]: c[1:] for c in b.cards_now()}
        ck("three cards side by side", len(cards) == 3 and len({c[1] for c in cards.values()}) == 1, cards)
        ck("a new card is half the canvas", near(cards["Walking map"][0] - cards["The reef at night"][0], 591, 4), cards)

        b.js("JBCanvas.setWidth(gBrowser.tabs[0], 30)")
        b.settle()
        ck("a card takes the width it's given", near(b.cards_now()[0][3], 348, 6), b.cards_now())
        b.js("JBCanvas.fit()")
        b.settle()
        widths = [c[3] for c in b.cards_now()]
        ck("Fit shares the canvas evenly", max(widths) - min(widths) <= 2 and near(sum(widths) + 16, 1173, 10), widths)
        b.js("for (const t of gBrowser.tabs) JBCanvas.setWidth(t, 50); gBrowser.selectedTab = gBrowser.tabs[2]")
        b.settle()
        b.js("gBrowser.selectedTab = gBrowser.tabs[0]")
        b.settle()
        ck("the overview marks the card you're on",
           b.js("return [...document.querySelectorAll('.jb-strip-card')].map(c => c.hasAttribute('selected'))") == [True, False, False])
        b.js("JBCanvas.fit()")
        b.settle()
        b.js("JBCanvas.toggleFull(gBrowser.tabs[1])")
        b.settle()
        ck("full width", near([c for c in b.cards_now() if c[0] == "Walking map"][0][3], 1173, 8), b.cards_now())
        b.js("JBCanvas.toggleFull(gBrowser.tabs[1])")
        b.settle()
        ck("and back to its width", near([c for c in b.cards_now() if c[0] == "Walking map"][0][3], widths[1], 3), b.cards_now())

        # Dragging the edge between two cards.
        b.js("JBCanvas.fit()")
        b.settle()
        first = b.cards_now()[0]
        x, y = first[1] + first[3] + 3, first[2] + first[4] / 2
        b.drag((x, y), (x + 137, y))
        b.settle()
        got = b.cards_now()[0][3]
        ck("dragging a card's edge resizes it", abs(got - first[3] - 137) <= 30 and got > first[3] + 60, (first[3], got))

        # Stacks.
        b.js("JBCanvas.fit(); JBCanvas.stack(gBrowser.tabs[2], gBrowser.tabs[1], 'below')")
        b.settle()
        now = {c[0]: c[1:] for c in b.cards_now()}
        a, c = now["Walking map"], now["Rye bread"]
        ck("stacked cards share a column", a[0] == c[0] and a[2] == c[2] and c[1] > a[1] + a[3], now)
        ck("the stack fills the height", near(a[3] + c[3] + 8, now["The reef at night"][3], 14), now)
        x, y = a[0] + a[2] / 2, a[1] + a[3] + (c[1] - a[1] - a[3]) / 2
        b.drag((x, y), (x, y + 120))
        b.settle()
        after = {c[0]: c[1:] for c in b.cards_now()}
        ck("dragging the line between them shares the height anew", after["Walking map"][3] > a[3] + 80, (a, after))
        ck("the list joins a stack's cards", b.js("return gBrowser.tabs[1].hasAttribute('jb-in-stack') && gBrowser.tabs[2].hasAttribute('jb-in-stack')"))
        b.js("gBrowser.selectedTab = gBrowser.tabs[2]; JBCanvas.toggleStack()")
        b.settle()
        ck("out of the stack: three columns again", len({c[1] for c in b.cards_now()}) == 3, b.cards_now())

        # Dragging a card by its header: to the front, then under another.
        b.js("JBCanvas.fit(); gBrowser.selectedTab = gBrowser.tabs[2]")
        b.settle()
        cards = b.cards_now()
        last, first = cards[2], cards[0]
        b.drag((last[1] + 90, last[2] + 14), (first[1] + 12, first[2] + 300), steps=14)
        b.settle()
        ck("a card dragged to the front goes first", b.js("return gBrowser.visibleTabs[0].label") == "Rye bread",
           b.js("return gBrowser.visibleTabs.map(t => t.label)"))
        cards = {c[0]: c[1:] for c in b.cards_now()}
        src, dst = cards["Rye bread"], cards["Walking map"]
        b.drag((src[0] + 90, src[1] + 14), (dst[0] + dst[2] / 2, dst[1] + dst[3] - 30), steps=14)
        b.settle()
        cards = {c[0]: c[1:] for c in b.cards_now()}
        ck("dropped on a card's lower part: stacked under it",
           cards["Rye bread"][0] == cards["Walking map"][0] and cards["Rye bread"][1] > cards["Walking map"][1], cards)
        b.js("JBCanvas.toggleStack(gBrowser.selectedTab)")
        b.settle()

        # Keys.
        b.js("JBCanvas.fit(); gBrowser.selectedTab = gBrowser.visibleTabs[0]")
        b.settle()
        b.key("ArrowRight", "Control", "Alt")
        b.settle()
        ck("Ctrl+Alt+Right: the next card", b.js("return gBrowser.visibleTabs.indexOf(gBrowser.selectedTab)") == 1)
        name = b.js("return gBrowser.selectedTab.label")
        b.key("ArrowRight", "Control", "Alt", "Shift")
        b.settle()
        ck("Ctrl+Alt+Shift+Right: moves the card", b.js("return gBrowser.visibleTabs[2].label") == name,
           b.js("return gBrowser.visibleTabs.map(t => t.label)"))
        b.key("3", "Alt")
        b.settle()
        ck("Alt+3: 30 %", b.js("return JBCanvas.widthOf(gBrowser.selectedTab)") == 30)

        # Pages keep running beside each other, and a page in full screen fills the window.
        b.js("JBCanvas.setWidth(gBrowser.selectedTab, 15)")
        b.settle()
        ck("the narrowest card stays in its column", b.js("""const p = gBrowser.getPanel(gBrowser.selectedBrowser);
          return p.querySelector(".browserContainer").getBoundingClientRect().width - p.getBoundingClientRect().width""") <= 1)
        b.js("JBCanvas.setWidth(gBrowser.selectedTab, 30)")
        b.settle()
        ck("every card on screen is drawn", b.js("return [...JBCanvas._cards.values()].every(t => t.linkedBrowser.docShellIsActive)"))
        b.js("gBrowser.selectedTab = gBrowser.visibleTabs[0]; JBCanvas.setWidth(gBrowser.selectedTab, 30)")
        b.settle()
        b.m.send("Marionette:SetContext", {"value": "content"})
        handle = None
        for h in b.m.send("WebDriver:GetWindowHandles", {}):
            b.m.send("WebDriver:SwitchToWindow", {"handle": h, "focus": False})
            title = b.m.send("WebDriver:GetTitle", {}).get("value")
            b.m.send("Marionette:SetContext", {"value": "chrome"})
            wanted = b.js("return gBrowser.selectedTab.label")
            b.m.send("Marionette:SetContext", {"value": "content"})
            if title == wanted:
                handle = h
                break
        ck("found the page of the selected card", handle)
        b.m.send("WebDriver:ExecuteScript", {"script": "const v = document.getElementById('v'); v.addEventListener('click', () => v.requestFullscreen());", "args": []})
        element = b.m.send("WebDriver:FindElement", {"using": "css selector", "value": "#v"})["value"]
        b.m.send("WebDriver:ElementClick", {"id": list(element.values())[0]})
        time.sleep(0.8)
        box = b.m.send("WebDriver:ExecuteScript", {"script": "return [innerWidth, innerHeight, !!document.fullscreenElement]", "args": []}).get("value")
        b.m.send("Marionette:SetContext", {"value": "chrome"})
        window = b.js("return [innerWidth, innerHeight]")
        ck("a page's full screen fills the window, from a narrow card", box[2] and box[0] >= window[0] - 1 and box[1] >= window[1] - 1, (box, window))
        b.m.send("Marionette:SetContext", {"value": "content"})
        b.m.send("WebDriver:ExecuteScript", {"script": "return document.exitFullscreen()", "args": []})
        b.m.send("Marionette:SetContext", {"value": "chrome"})
        time.sleep(0.6)
        b.settle()
        ck("and the card comes back as it was", near(b.cards_now()[0][3], 348, 8), b.cards_now())

        # Closing, and Undo.
        n = b.js("return gBrowser.visibleTabs.length")
        b.js("JBCanvas.close(gBrowser.selectedTab)")
        b.settle()
        ck("closing a card says so", "visible" in (b.js("return document.getElementById('jb-toast').className") or ""))
        b.js("document.querySelector('#jb-toast .jb-toast-action').click()")
        b.until(f"gBrowser.visibleTabs.length == {n}")
        ck("Undo brings it back", True)
        return ck.finish(b)


# ------------------------------------------------------------------------------------------------ the Lazy Toolbar, the Gallery
def panels():
    ck = Checks("panels")
    with Browser(cards=["/reef", "/map", "/bread", "/stars"]) as b:
        b.key("t", "Control")
        b.until("JBLazy.isOpen")
        n = b.js("return gBrowser.tabs.length")
        ck("Ctrl+T opens the Lazy Toolbar, and no card yet", n == 4, n)
        rows = "return [...document.querySelectorAll('.jb-lazy-row')].map(r => [r.dataset.kind, r.querySelector('.jb-lazy-label')?.textContent, r.querySelector('.jb-lazy-detail')?.textContent])"

        def ask(text):
            b.js("JBLazy.input.value = arguments[0]; JBLazy.input.dispatchEvent(new Event('input'))", text)
            time.sleep(0.35)
            return b.js(rows)
        for sum_, want in {"12*7+1": "85", "15% of 80": "12", "(2+3)^2": "25", "10/4": "2.5"}.items():
            got = ask(sum_)
            ck(f"sums: {sum_} = {want}", any(r[0] == "sum" and want in (r[1] or "") for r in got), got[:3])
        ck("a date isn't a sum", not any(r[0] == "sum" for r in ask("2026-12-24")), b.js(rows)[:3])
        ck("finds an open card", any(r[1] == "Walking map" for r in ask("walk")), b.js(rows))
        ck("finds a command", any(r[0] == "command" and "Gallery" in r[1] for r in ask("gallery")), b.js(rows))
        b.key("Escape")
        b.until("!JBLazy.isOpen && document.getElementById('jb-lazy').hidden", 3)
        ck("Esc closes it, and leaves nothing behind", b.js("return document.getElementById('jb-lazy').hidden && !document.documentElement.hasAttribute('jb-floating') && gBrowser.tabs.length") == 4,
           b.js("return [document.getElementById('jb-lazy').hidden, document.documentElement.hasAttribute('jb-floating'), gBrowser.tabs.length, [...JBOverlay._open].map(e => e.id), document.getElementById('jb-lazy').getAnimations({ subtree: true }).map(a => a.playState)]"))
        b.js("JBLazy.open('new'); JBLazy.input.value = arguments[0]; JBLazy.input.dispatchEvent(new Event('input'))", b.base + "/notes")
        time.sleep(0.3)
        b.key("Enter")
        b.until("gBrowser.selectedTab.label == 'Notes'")
        ck("an address opens in a new card", b.js("return gBrowser.tabs.length") == 5)

        b.js("JBGallery.open()")
        b.until("JBGallery.isOpen && document.querySelectorAll('.jb-tile').length == 5")
        b.settle()
        ck("the Gallery shows every card", True)
        b.settle()
        b.until("getComputedStyle(document.body).opacity == '0'", 5)       # it fades: slower on a small machine
        ck("the rest of the window clears for it", True)
        shown = b.js("""return [...document.querySelectorAll('.jb-tile')].map(t => { const c = t.querySelector('canvas');
            if (!c || !c.width) return 0; const x = new OffscreenCanvas(c.width, c.height).getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let s = new Set();
            for (let i = 0; i < d.length; i += 404) s.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return s.size; })""")
        ck("with a picture of each page", all(s > 3 for s in shown), shown)
        b.js("const f = document.querySelector('.jb-gallery-filter'); f.value = 'rye'; f.dispatchEvent(new Event('input'))")
        ck("typing finds a card", b.js("return [...document.querySelectorAll('.jb-tile')].filter(t => !t.hidden).length") == 1)
        b.js("document.querySelector('.jb-gallery-filter').focus()")
        b.key("Enter")
        b.until("!JBGallery.isOpen")
        ck("and is back after it", b.js("return document.documentElement.hasAttribute('jb-gallery')") is False)
        ck("Enter goes to it", b.js("return gBrowser.selectedTab.label") == "Rye bread")
        b.js("JBGallery.open()")
        b.until("JBGallery.isOpen")
        b.settle()
        b.js("[...document.querySelectorAll('.jb-tile')].find(t => t.textContent.includes('Notes')).focus()")
        b.key("Delete")
        b.until("gBrowser.tabs.length == 4")
        ck("Delete closes a card in the Gallery", b.js("return document.querySelectorAll('.jb-tile').length") == 4)
        b.key("Escape")
        b.until("!JBGallery.isOpen")

        b.js("JBHotkeys.open()")
        b.settle()
        text = b.js("return document.querySelector('.jb-hotkeys-panel').innerText")
        ck("the shortcuts sheet", "Ctrl" in text and "Gallery" in text, text[:200])
        b.js("JBHotkeys.close()")
        b.js("JBToast.show('Hello')")
        ck("a message shows", b.js("return document.getElementById('jb-toast').textContent").startswith("Hello"))

        # The glass really blurs the page behind it.
        b.js("gBrowser.selectedTab = gBrowser.tabs[0]")
        b.settle()
        b.js("JBLazy.open('current', '')")
        b.settle()
        from PyQt6.QtGui import QGuiApplication, QImage
        _app = QGuiApplication.instance() or QGuiApplication(sys.argv[:1])
        out = Path(tempfile.gettempdir()) / f"jb-ui-check-{os.getpid()}.png"
        b.shot(out)
        im = QImage(str(out))
        out.unlink()
        box = b.rect(".jb-lazy-panel")

        def detail(x0, x1, y0, y1):
            total = n = 0
            for y in range(int(y0), int(y1), 3):
                for x in range(int(x0), int(x1)):
                    total += abs(im.pixelColor(x, y).lightness() - im.pixelColor(x + 1, y).lightness())
                    n += 1
            return total / max(1, n)
        inside = detail(box[0] + 2, box[0] + 9, box[1] + 60, box[1] + box[3] - 30)
        beside = detail(box[0] - 12, box[0] - 5, box[1] + 60, box[1] + box[3] - 30)
        ck("the panel's glass blurs the page behind it", inside < beside / 4, (round(inside, 2), round(beside, 2)))
        return ck.finish(b)


# ------------------------------------------------------------------------------------------------ spaces, the sidebar
def spaces():
    ck = Checks("spaces")
    with Browser(cards=["/reef", "/map"]) as b:
        ck("three spaces to start with", b.js("return JBSpaces.list.map(s => s.name)") == ["Home", "Work", "Other"],
           b.js("return JBSpaces.list.map(s => s.name)"))
        ck("their icons are drawn", b.ajs("""
            const images = [...document.querySelectorAll('#jb-spaces .jb-tile-icon img')];
            await Promise.all(images.map(i => i.decode()));
            return images.length == 3 && images.every(i => i.naturalWidth == 72);"""))
        b.js("JBSpaces.switchTo(JBSpaces.list[1].id)")
        b.until("JBSpaces.active.name == 'Work' && gBrowser.visibleTabs.length >= 1")
        b.settle()
        ck("another space shows its own cards", b.js("return gBrowser.visibleTabs.every(t => JBSpaces.spaceOf(t).name == 'Work')"))
        ck("with its own logins", b.js("return gBrowser.selectedTab.userContextId > 0"))
        ck("the plate is under its tile", b.js("""
            const m = document.querySelector('.jb-space-marker').getBoundingClientRect();
            const t = document.querySelector('.jb-space-button[active]').getBoundingClientRect();
            return Math.abs(m.left + m.width / 2 - t.left - t.width / 2) <= 2 && Math.abs(m.top + m.height / 2 - t.top - t.height / 2) <= 2;"""))
        b.js("JBSpaces.switchTo('home')")
        b.until("JBSpaces.active.id == 'home'")
        b.settle()

        # A new space, from its panel.
        b.js("JBSidebar.editSpace(null)")
        b.until("document.getElementById('jb-space-editor')?.state == 'open' || document.getElementById('jb-space-editor')?.matches?.(':popover-open') || document.getElementById('jb-space-editor')?.isConnected")
        time.sleep(0.4)
        b.js("""const p = document.getElementById('jb-space-editor'); const i = p.querySelector('input');
             i.value = 'Garden'; i.dispatchEvent(new Event('input')); p.querySelector('.jb-primary').click()""")
        b.until("JBSpaces.list.some(s => s.name == 'Garden')")
        ck("a new space from the panel", b.js("return JBSpaces.list.length") == 4)
        time.sleep(0.4)
        b.js("JBSpaces.switchTo('home')")
        b.settle()
        b.js("JBSpaces.moveCard(gBrowser.tabs[0], JBSpaces.list[3])")
        b.settle()
        ck("a card moves to another space", b.js("return gBrowser.tabs.filter(t => JBSpaces.spaceOf(t)?.name == 'Garden' && !t.closing).length") >= 1,
           b.js("return gBrowser.tabs.map(t => [t.label, JBSpaces.spaceOf(t)?.name])"))

        # Old spaces with emoji icons get the symbols.
        ck("an emoji of JBrowser 2 becomes its symbol", b.js("return [JBIcons.name('\\u{1F3E0}'), JBIcons.name('\\u{1F4BC}'), JBIcons.name('\\u{1F980}')]") == ["home", "work", None],
           b.js("return [JBIcons.name('\\u{1F3E0}'), JBIcons.name('\\u{1F4BC}'), JBIcons.name('\\u{1F980}')]"))

        # Favourites.
        b.js("JBSpaces.switchTo('home'); JBFavourites.add(arguments[0], 'Notes')", b.base + "/notes")
        b.until("document.querySelectorAll('.jb-fav').length == 1")
        time.sleep(0.3)
        ck("a favourite without an icon shows a letter", b.js("return document.querySelector('.jb-fav').textContent.trim()") == "1",
           b.js("return document.querySelector('.jb-fav').outerHTML"))
        b.js("document.querySelector('.jb-fav').click()")
        b.until("gBrowser.selectedTab.label == 'Notes'")
        ck("it opens in a card", b.js("return gBrowser.selectedTab.hasAttribute('jb-fav')"))

        # Compact: the sidebar out of the way.
        b.key("b", "Control")
        b.until("document.documentElement.hasAttribute('jb-compact')")
        b.settle()
        ck("Ctrl+B hides the sidebar", b.js("return getComputedStyle(document.getElementById('sidebar-container')).visibility") == "hidden")
        ck("the canvas takes its place", b.js("return gBrowser.tabpanels.getBoundingClientRect().left") < 20)
        b.key("b", "Control")
        b.until("!document.documentElement.hasAttribute('jb-compact')")
        b.settle()
        return ck.finish(b)


# ------------------------------------------------------------------------------------------------ pages: new card, Settings, About
def pages():
    ck = Checks("pages")
    with Browser(cards=["/reef"]) as b:
        b.js("gBrowser.selectedTab = JBSpaces.newCard()")
        b.until("gBrowser.selectedBrowser.currentURI.spec == 'about:newcard' && gBrowser.selectedBrowser.contentDocument?.querySelectorAll('.site').length")
        ck("the new card page is JBrowser's own", b.js("return BROWSER_NEW_TAB_URL") == "about:newcard")
        ck("the address bar stays empty on it", b.js("return gURLBar.value") == "", b.js("return gURLBar.value"))
        ck("in the parent process", not b.js("return gBrowser.selectedBrowser.isRemoteBrowser"))
        ck("Firefox's new tab page never starts", not b.js("return !!AboutNewTab.activityStream"))
        ck("five sites to begin with", b.js("return gBrowser.selectedBrowser.contentDocument.querySelectorAll('.site').length") == 5)
        b.js("gBrowser.selectedBrowser.contentDocument.getElementById('search').click()")
        b.until("JBLazy.isOpen")
        ck("its field opens the Lazy Toolbar", True)
        b.js("JBLazy.close()")
        time.sleep(0.2)
        b.js("gBrowser.selectedBrowser.contentWindow.windowUtils; gBrowser.selectedBrowser.focus()")
        b.key("w")
        b.until("JBLazy.isOpen && JBLazy.input.value == 'w'")
        ck("typing on it goes there too", True)
        b.js("JBLazy.close()")
        b.js("openTrustedLinkIn(arguments[0], 'current')", b.base + "/stars")
        b.until("gBrowser.selectedTab.label == 'December sky'")
        ck("a site opens from it", b.js("return gBrowser.selectedBrowser.isRemoteBrowser"))

        b.js("openPreferences('paneJbrowser')")
        b.until("gBrowser.selectedBrowser.contentDocument?.querySelectorAll('.jb-settings-card').length == 7")
        time.sleep(0.4)
        doc = "const d = gBrowser.selectedBrowser.contentDocument;"
        ck("Settings: seven sections", True)
        ck("nothing overflows", b.js(doc + "const m = d.querySelector('.main-content'); const end = m.getBoundingClientRect().right; return [...m.querySelectorAll('*')].every(e => !e.getClientRects().length || e.getBoundingClientRect().right <= end)"))
        ck("it names the version and the engine", b.js(doc + "return d.querySelector('.jb-settings-head').textContent").count("3") >= 2,
           b.js(doc + "return d.querySelector('.jb-settings-head').textContent"))
        ck("no Home, Labs, AI or Mozilla categories", b.js(doc + """return ['category-home', 'category-experimental', 'category-ai-features', 'category-more-from-mozilla']
            .every(id => !d.getElementById(id) || !d.getElementById(id).getClientRects().length)"""))
        b.js(doc + "const s = [...d.querySelectorAll('select')].find(s => [...s.options].some(o => o.value == 'windows')); s.value = 'windows'; s.dispatchEvent(new d.defaultView.Event('change', { bubbles: true }))")
        # Updates: nothing to show at first; a newer release puts a button in the sidebar and in Settings.
        ck("no update button without an update", b.js("return document.getElementById('jb-update').hidden"))
        b.js("Services.prefs.setStringPref('jbrowser.updates.url', arguments[0]); JBCommands.run('updates.check')", b.base + "/release")
        b.until("!document.getElementById('jb-update').hidden")
        ck("a newer release shows in the sidebar", b.js("return document.getElementById('jb-update').title") == "JBrowser 9.9.9 is out")
        ck("and in Settings", b.js(doc + "return d.querySelector('.jb-update-button').textContent") == "Update to 9.9.9")
        ck("and stays known", b.js("return Services.prefs.getStringPref('jbrowser.updates.known')") == "9.9.9")
        b.js("Services.prefs.setStringPref('jbrowser.version', '9.9.9'); JBCommands.run('updates.check')")
        b.until("document.getElementById('jb-update').hidden")
        ck("gone once it's installed", b.js(doc + "return d.querySelector('.jb-update-button').textContent") in ("Up to date", "Checking\u2026"))
        ck("the accent setting works", b.js("return document.documentElement.getAttribute('jb-accent')") == "windows")
        return ck.finish(b)


# ------------------------------------------------------------------------------------------------ incognito, the welcome, restoring
def session():
    ck = Checks("session")
    profile = Path(tempfile.mkdtemp(prefix="jb-ui-session-"))
    import shutil
    try:
        prefs = {"browser.startup.page": 3, "browser.sessionstore.resume_from_crash": True, "jbrowser.welcome.done": False,
                 "browser.sessionstore.interval": 300}
        b = Browser(cards=["/reef", "/map", "/bread"], profile=profile, prefs=prefs)
        with b:
            b.until("typeof JBWelcome != 'undefined' && document.getElementById('jb-welcome') && !document.getElementById('jb-welcome').hidden")
            ck("the welcome shows on a first start", True)
            ck("with JBrowser's mark", b.ajs("const i = document.querySelector('#jb-welcome img'); await i.decode(); return i.naturalWidth > 100"))
            b.js("JBWelcome.finish()")
            b.until("Services.prefs.getBoolPref('jbrowser.welcome.done')")
            time.sleep(0.3)
            b.js("JBCanvas.setWidth(gBrowser.tabs[0], 30); JBCanvas.stack(gBrowser.tabs[2], gBrowser.tabs[1], 'below')")
            b.settle()
            before = b.cards_now()
            # Incognito.
            b.js("OpenBrowserWindow({ private: true })")
            b.until("[...Services.wm.getEnumerator('navigator:browser')].some(w => w.JBSpaces?.privateWindow && w.gBrowser?.selectedBrowser.contentDocument?.getElementById('incognito'))")
            ck("incognito: dark, and one space", b.js("""const w = [...Services.wm.getEnumerator('navigator:browser')].find(w => w.JBSpaces?.privateWindow);
                return w.JBSpaces.list.length == 1 && w.getComputedStyle(w.document.documentElement).colorScheme.includes('dark')"""))
            b.js("[...Services.wm.getEnumerator('navigator:browser')].find(w => w.JBSpaces?.privateWindow).close()")
            time.sleep(0.6)
            b.stop()
            b.cards = []
            b.extra["jbrowser.welcome.done"] = True
            (profile / "prefs.js").exists()
            b.start()
            b.until("gBrowser.tabs.length == 3 && [...gBrowser.tabs].every(t => /reef|map|bread/i.test(t.label))")
            b.settle()
            time.sleep(0.5)
            after = b.cards_now()
            ck("the cards come back where they were, stack and widths too",
               [c[1:] for c in sorted(before)] == [c[1:] for c in sorted(after)], (before, after))
            if os.environ.get("JB_TRY_UI"):  # an older engine, without the patch for this
                return ck.finish(b)
            b.until("[...JBCanvas._cards.values()].filter(t => { const r = document.getElementById(t.linkedPanel).getBoundingClientRect(); return r.left < innerWidth; }).every(t => !t.hasAttribute('pending'))")
            ck("cards on screen load by themselves", True)
            return ck.finish(b)
    finally:
        shutil.rmtree(profile, ignore_errors=True)


GROUPS = {"canvas": canvas, "panels": panels, "spaces": spaces, "pages": pages, "session": session}


def main() -> int:
    names = sys.argv[1:] or list(GROUPS)
    if len(names) == 1:
        return GROUPS[names[0]]()
    started = time.time()

    def start(name):
        return subprocess.Popen([sys.executable, __file__, name], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                encoding="utf-8", errors="replace", env=dict(os.environ, PYTHONUTF8="1"))
    together = (os.cpu_count() or 1) >= 8                        # one after the other on a small machine (GitHub's)
    runs = {n: start(n) if together else None for n in names}
    code = 0
    for name, run in runs.items():
        run = run or start(name)
        try:
            out, _ = run.communicate(timeout=150)
        except subprocess.TimeoutExpired:
            run.kill()
            out = (run.communicate()[0] or "") + "\nTIMED OUT"
        code |= run.returncode or 0
        lines = [line for line in out.splitlines() if not line.startswith("ok  ")] if "-v" not in sys.argv else out.splitlines()
        print(f"== {name}", *lines, sep="\n")
    print(f"{'everything passed' if not code else 'FAILED'} in {time.time() - started:.0f} s")
    return code


if __name__ == "__main__":
    _ = json, default_prefs
    sys.exit(main())
