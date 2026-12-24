"""Vector icons rendered from the Windows 11 "Segoe Fluent Icons" font (MDL2 fallback),
plus the JBrowser logo (assets/jbrowser.png and jbrowser-small.png)."""
from __future__ import annotations

import os
import tempfile
from functools import lru_cache

from PyQt6.QtCore import QRect, QRectF, QSize, Qt
from PyQt6.QtGui import QColor, QFont, QFontDatabase, QIcon, QIconEngine, QImage, QPainter, QPen, QPixmap

from jbrowser.paths import resource_path

GLYPHS = {
    "back": "", "forward": "", "refresh": "", "stop": "", "cancel": "",
    "close": "", "min": "", "max": "", "restore": "", "add": "",
    "settings": "", "download": "", "history": "", "star": "", "star_fill": "",
    "search": "", "more": "", "lock": "", "unlock": "", "shield": "",
    "moon": "", "volume": "", "mute": "", "menu": "", "sidebar": "",
    "openpane": "", "closepane": "", "key": "", "code": "", "zoom_in": "",
    "zoom_out": "", "globe": "", "world": "", "page": "", "delete": "",
    "edit": "", "copy": "", "folder": "", "folder_open": "", "open_file": "",
    "pause": "", "play": "", "check": "", "sync": "", "pin": "",
    "keyboard": "", "help": "", "filter": "", "grid": "", "taskview": "",
    "fullscreen": "", "exit_fullscreen": "", "sun": "", "eye": "",
    "incognito": "", "network": "", "vpn": "", "info": "", "warning": "",
    "error": "", "print": "", "save": "", "share": "", "camera": "",
    "mic": "", "mappin": "", "ringer": "", "paste": "", "font": "",
    "mouse": "", "tv": "", "lightning": "", "people": "", "work": "",
    "link": "", "newwindow": "", "bug": "", "columns": "", "picture": "",
    "clear": "", "connect": "", "chev_down": "", "chev_up": "",
    "chev_left": "", "chev_right": "", "selectall": "", "home": "",
    "lightbulb": "", "dock_left": "", "dock_right": "", "tiles": "",
    "speed": "", "tag": "", "cloud": "", "bookmarks": "", "list": "",
    "clock": "", "timer": "", "power": "", "switch": "", "fingerprint": "",
    "permissions": "", "emoji": "", "crop": "", "repair": "",
    "developer": "", "blocked": "", "people2": "", "heart": "",
    "archive": "", "unpin": "",
}
# Newer glyphs, written as code points (Segoe Fluent Icons).
GLYPHS.update({"colour": "", "gallery": "", "drag": "", "layers": "", "expand": "",
               "collapse": ""})

GLYPHS.update({"stack": "", "reading": ""})   # DockBottom, ReadingMode

_font_family: str | None = None


def icon_font_family() -> str:
    global _font_family
    if _font_family is None:
        fams = set(QFontDatabase.families())
        _font_family = next((f for f in ("Segoe Fluent Icons", "Segoe MDL2 Assets") if f in fams), "Segoe UI Symbol")
    return _font_family


def glyph(name: str) -> str:
    return GLYPHS.get(name, name if len(name) == 1 else "")


class GlyphIconEngine(QIconEngine):
    """Paints a font glyph; colour resolves from the live theme unless fixed."""

    def __init__(self, char: str, color: QColor | str | None = None, scale: float = 0.62):
        super().__init__()
        self.char = char
        self.color = color
        self.scale = scale

    def _resolve(self, mode: QIcon.Mode) -> QColor:
        from jbrowser.ui.theme import _theme
        if isinstance(self.color, QColor):
            c = QColor(self.color)
        elif isinstance(self.color, str) and _theme is not None:
            c = _theme.c(self.color)
        elif _theme is not None:
            c = _theme.c("text")
        else:
            c = QColor("#ffffff")
        if mode == QIcon.Mode.Disabled:
            c.setAlphaF(c.alphaF() * 0.35)
        return c

    def paint(self, painter: QPainter, rect: QRect, mode: QIcon.Mode, state: QIcon.State) -> None:
        painter.save()
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.setRenderHint(QPainter.RenderHint.TextAntialiasing)
        font = QFont(icon_font_family())
        font.setPixelSize(max(1, int(round(min(rect.width(), rect.height()) * self.scale))))
        painter.setFont(font)
        painter.setPen(self._resolve(mode))
        painter.drawText(QRectF(rect), Qt.AlignmentFlag.AlignCenter, self.char)
        painter.restore()

    def scaledPixmap(self, size: QSize, mode: QIcon.Mode, state: QIcon.State, scale: float) -> QPixmap:
        scale = max(1.0, scale)
        pm = QPixmap(QSize(max(1, int(size.width() * scale)), max(1, int(size.height() * scale))))
        pm.setDevicePixelRatio(scale)
        pm.fill(Qt.GlobalColor.transparent)
        p = QPainter(pm)
        self.paint(p, QRect(0, 0, size.width(), size.height()), mode, state)
        p.end()
        return pm

    def pixmap(self, size: QSize, mode: QIcon.Mode, state: QIcon.State) -> QPixmap:
        return self.scaledPixmap(size, mode, state, 1.0)

    def clone(self) -> "GlyphIconEngine":
        return GlyphIconEngine(self.char, self.color, self.scale)


def icon(name: str, color: QColor | str | None = None, scale: float = 0.62) -> QIcon:
    return QIcon(GlyphIconEngine(glyph(name), color, scale))


def draw_glyph(painter: QPainter, rect: QRectF | QRect, name: str, color: QColor, px: float | None = None) -> None:
    painter.save()
    font = QFont(icon_font_family())
    r = QRectF(rect)
    font.setPixelSize(max(1, int(round(px if px else min(r.width(), r.height()) * 0.62))))
    painter.setFont(font)
    painter.setPen(color)
    painter.drawText(r, Qt.AlignmentFlag.AlignCenter, glyph(name))
    painter.restore()


def draw_emoji(painter: QPainter, rect: QRectF | QRect, text: str, px: float | None = None) -> None:
    painter.save()
    r = QRectF(rect)
    font = QFont("Segoe UI Emoji")
    font.setPixelSize(max(1, int(round(px if px else min(r.width(), r.height()) * 0.7))))
    painter.setFont(font)
    painter.setPen(QPen(QColor("#ffffff")))  # colour glyphs ignore it, but a pen must be set
    painter.drawText(r, Qt.AlignmentFlag.AlignCenter, text)
    painter.restore()


def glyph_png(name: str, color: QColor, size: int = 16) -> str:
    """Render a glyph to a PNG (plus @2x) for use inside Qt style sheets."""
    folder = os.path.join(tempfile.gettempdir(), "jbrowser-ui")
    os.makedirs(folder, exist_ok=True)
    base = os.path.join(folder, f"{name}-{color.name(QColor.NameFormat.HexArgb)[1:]}-{size}")
    for suffix, factor in (("", 1), ("@2x", 2)):
        path = f"{base}{suffix}.png"
        if not os.path.exists(path):
            img = QImage(size * factor, size * factor, QImage.Format.Format_ARGB32_Premultiplied)
            img.fill(Qt.GlobalColor.transparent)
            p = QPainter(img)
            p.setRenderHint(QPainter.RenderHint.Antialiasing)
            draw_glyph(p, QRectF(0, 0, size * factor, size * factor), name, color, px=size * factor * 0.75)
            p.end()
            img.save(path)
    return (base + ".png").replace("\\", "/")


# ------------------------------------------------------------------------------ logo
@lru_cache(maxsize=48)
def _logo_image(px: int) -> QImage:
    """The mark at ``px`` pixels. Below 40 px it's a simpler drawing with a wider J, made to be small."""
    source = QImage(resource_path("assets", "jbrowser.png" if px >= 40 else "jbrowser-small.png"))
    return source.scaled(px, px, Qt.AspectRatioMode.IgnoreAspectRatio, Qt.TransformationMode.SmoothTransformation)


def paint_logo(p: QPainter, rect: QRectF) -> None:
    """JBrowser's mark: two pages of frosted glass side by side, with the J as the gap between them."""
    screen = p.deviceTransform().mapRect(QRectF(rect))      # in real pixels: display scaling and animations included
    px = max(8, round(max(screen.width(), screen.height())))
    if px > 64:                                             # an animated size shouldn't fill the cache
        px = min(512, (px + 31) // 32 * 32)
    p.save()
    p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)
    p.drawImage(QRectF(rect), _logo_image(px))
    p.restore()

def logo_pixmap(size: int) -> QPixmap:
    pm = QPixmap(size, size)
    pm.fill(Qt.GlobalColor.transparent)
    p = QPainter(pm)
    paint_logo(p, QRectF(size * 0.04, size * 0.04, size * 0.92, size * 0.92))
    p.end()
    return pm


def app_icon() -> QIcon:
    ic = QIcon()
    for s in (16, 20, 24, 32, 40, 48, 64, 128, 256):
        ic.addPixmap(logo_pixmap(s))
    return ic
