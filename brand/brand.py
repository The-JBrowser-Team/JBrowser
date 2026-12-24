"""Everything that carries JBrowser's logo, made from one drawing: the mark in frosted glass (glass.html), and the name
in M+ 1p Heavy (fonts/).

    python brand/brand.py            the browser's branding, from the masters in masters/
    python brand/brand.py --render   the masters too (a few minutes; needs a JBrowser build, JB_EXE)
    python brand/brand.py --site DIR the website's pictures (DIR: this repository)

The mark: two pages side by side, cut from slabs of frosted glass on a blue plate; the J is the gap between them.
From 40 px up it's seen at an angle. Below that it's seen from the front, with a wider J, so it stays readable.
"""
from __future__ import annotations

import argparse
import base64
import struct
import sys
import zlib
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
MASTERS = HERE / "masters"
BRANDING = REPO / "src/browser/branding/jbrowser"
APP = REPO / "src/browser/base/content/jbrowser"
FONT = HERE / "fonts/mplus-1p-heavy.ttf"

ANGLE = "yaw=-16&pitch=11&view=1.18"
FRONT = "yaw=0&pitch=0&view=1.03&gap=0.165"
BLUE = "plate=0.012,0.070,0.72"
BLACK = "look=dark&plate=0.012,0.013,0.018"
SHEET = "M6.6 1.5H17.4A2.4 2.4 0 0 1 19.8 3.9V20.1A2.4 2.4 0 0 1 17.4 22.5H6.6A2.4 2.4 0 0 1 4.2 20.1V3.9A2.4 2.4 0 0 1 6.6 1.5Z"
PLUS = "M10.2 4.4A1.8 1.8 0 0 1 13.8 4.4V10.2H19.6A1.8 1.8 0 0 1 19.6 13.8H13.8V19.6A1.8 1.8 0 0 1 10.2 19.6V13.8H4.4A1.8 1.8 0 0 1 4.4 10.2H10.2Z"
WINDOW = ("M4.6 3.4H19.4A2.4 2.4 0 0 1 21.8 5.8V18.2A2.4 2.4 0 0 1 19.4 20.6H4.6A2.4 2.4 0 0 1 2.2 18.2V5.8A2.4 2.4 0 0 1 4.6 3.4Z"
          "M5.1 9.2V17.7H18.9V9.2Z")
GLYPH = "yaw=-13&pitch=11&view=1.12&depth=0.3&milk=3.4&polish=0.17&key=17&exposure=1.45&matte=1"

# name: (pixels, samples, what glass.html draws)
RENDERS = {
    "mark": (1024, 900, f"{ANGLE}&{BLUE}"),
    "mark-small": (384, 1200, f"{FRONT}&{BLUE}"),
    "incognito": (640, 900, f"{ANGLE}&{BLACK}"),
    "incognito-small": (384, 1200, f"{FRONT}&{BLACK}&exposure=1.9"),
    "sheet": (512, 2400, f"path={quote(SHEET)}&yaw=-13&pitch=9&view=1.08&depth=0.2&milk=3.8&polish=0.17&key=17&exposure=1.5&matte=1"),
    "plus": (192, 4000, f"path={quote(PLUS)}&{GLYPH}"),
    "window": (192, 4000, f"path={quote(WINDOW)}&{GLYPH}"),
}

INK, PAPER = "#17181c", "#f1f2f5"
TILE = "#2f62e8"


def render(names) -> None:
    sys.path.insert(0, str(HERE))
    from render import Renderer
    with Renderer() as r:
        for name in names or RENDERS:
            size, spp, query = RENDERS[name]
            r.glass(MASTERS / f"{name}.png", f"size={size}&spp={spp}&{query}")


# The website's mark turns with the pointer: 16 views, 4 degrees apart, on one sheet of 4 by 4.
TURN = range(-44, 17, 4)
TURN_SIZE = 600


def turn(names=None) -> None:
    sys.path.insert(0, str(HERE))
    from render import Renderer
    with Renderer() as r:
        for yaw in TURN:
            r.glass(MASTERS / f"turn/{yaw}.png", f"size={TURN_SIZE}&spp=2600&yaw={yaw}&pitch=11&view=1.24&{BLUE}")


# ------------------------------------------------------------------------------------------------ pictures
def _qt():
    from PyQt6 import QtCore, QtGui
    return QtCore, QtGui


class Art:
    def __init__(self) -> None:
        self.C, self.G = _qt()
        self.app = self.G.QGuiApplication.instance() or self.G.QGuiApplication(sys.argv[:1])
        self._cache = {}
        self.family = self.G.QFontDatabase.applicationFontFamilies(self.G.QFontDatabase.addApplicationFont(str(FONT)))[0]

    def master(self, name: str):
        if name not in self._cache:
            image = self.G.QImage(str(MASTERS / f"{name}.png"))
            if image.isNull():
                raise SystemExit(f"no masters/{name}.png: run brand.py --render")
            self._cache[name] = self._trim(image.convertToFormat(self.G.QImage.Format.Format_ARGB32_Premultiplied))
        return self._cache[name]

    def _trim(self, image):
        """Cut away the empty border, keeping the picture square and centred."""
        w, h = image.width(), image.height()
        alpha = image.convertToFormat(self.G.QImage.Format.Format_Alpha8)
        bits = alpha.constBits().asstring(alpha.sizeInBytes())
        line = alpha.bytesPerLine()
        rows = [y for y in range(h) if max(bits[y * line:y * line + w]) > 10]
        cols = [x for x in range(w) if max(bits[x::line]) > 10]
        side = max(rows[-1] - rows[0], cols[-1] - cols[0]) + 1
        cx, cy = (cols[0] + cols[-1] + 1) // 2, (rows[0] + rows[-1] + 1) // 2
        return image.copy(cx - side // 2, cy - side // 2, side, side)

    def blank(self, w: int, h: int, colour: str | None = None):
        image = self.G.QImage(w, h, self.G.QImage.Format.Format_ARGB32_Premultiplied)
        image.fill(self.G.QColor(colour) if colour else self.C.Qt.GlobalColor.transparent)
        return image

    def painter(self, image):
        p = self.G.QPainter(image)
        p.setRenderHints(p.RenderHint.Antialiasing | p.RenderHint.SmoothPixmapTransform | p.RenderHint.TextAntialiasing)
        return p

    def put(self, p, source, x: float, y: float, size: float) -> None:
        dpr = 1
        n = max(1, round(size * dpr))
        small = source.scaled(n, n, self.C.Qt.AspectRatioMode.IgnoreAspectRatio, self.C.Qt.TransformationMode.SmoothTransformation)
        p.drawImage(self.C.QPointF(x, y), small)

    def mark(self, size: int, kind: str = "mark", pad: float = 0.0):
        """The mark on a clear ground, ``size`` px; ``pad``: the share of the side left free."""
        source = self.master(kind if size * (1 - pad) >= 40 else f"{kind}-small")
        image = self.blank(size, size)
        p = self.painter(image)
        inner = round(size * (1 - pad))
        self.put(p, source, (size - inner) / 2, (size - inner) / 2, inner)
        p.end()
        return image

    def tile(self, size: int, glyph: str, colour: str = TILE):
        """A small tool icon: a glyph in glass on a coloured tile (new card, new window)."""
        image = self.blank(size, size)
        p = self.painter(image)
        p.setPen(self.C.Qt.PenStyle.NoPen)
        rect = self.C.QRectF(0, 0, size, size)
        p.setBrush(self.G.QColor(colour))
        p.drawRoundedRect(rect, size * 0.28, size * 0.28)
        inner = size * 0.78
        self.put(p, self.master(glyph), (size - inner) / 2, (size - inner) / 2, inner)
        p.end()
        return image

    def document(self, size: int, label: str = ""):
        """A page, in glass, with the mark on it: the icon of files JBrowser opens."""
        image = self.blank(size, size)
        p = self.painter(image)
        # An edge, so the page stands out on white too.
        edge = self.G.QImage(self.master("sheet"))
        q = self.painter(edge)
        q.setCompositionMode(q.CompositionMode.CompositionMode_SourceIn)
        q.fillRect(edge.rect(), self.G.QColor(52, 74, 128, 150))
        q.end()
        rim = max(0.6, size * 0.012)
        inner = size - 2 * rim
        for dx, dy in ((-rim, 0), (rim, 0), (0, -rim), (0, rim)):
            self.put(p, edge, rim + dx, rim + dy, inner)
        self.put(p, self.master("sheet"), rim, rim, inner)
        m = size * ((0.42 if not label else 0.36) if size >= 40 else 0.6)
        self.put(p, self.mark(max(8, round(m))), (size - m) / 2, size * ((0.32 if not label else 0.2) if size >= 40 else 0.2), m)
        if label and size >= 40:
            font = self.G.QFont(self.family)
            font.setPixelSize(round(size * 0.17))
            p.setFont(font)
            p.setPen(self.G.QColor("#c8372d"))
            p.drawText(self.C.QRectF(0, size * 0.6, size, size * 0.24), self.C.Qt.AlignmentFlag.AlignCenter, label)
        p.end()
        return image

    def text(self, p, text: str, x: float, y: float, px: float, colour: str, centre: bool = False) -> float:
        font = self.G.QFont(self.family)
        font.setPixelSize(round(px))
        font.setWordSpacing(-0.13 * px)                 # the font's own space is a wide one
        path = self.G.QPainterPath()
        path.addText(0, 0, font, text)
        width = path.boundingRect().width()
        p.save()
        p.translate(x - width / 2 - path.boundingRect().x() if centre else x, y)
        p.fillPath(path, self.G.QColor(colour))
        p.restore()
        return width

    def outline(self, text: str, px: int = 100):
        """The name as an SVG path: (path data, box)."""
        font = self.G.QFont(self.family)
        font.setPixelSize(px)
        path = self.G.QPainterPath()
        path.addText(0, 0, font, text)
        out, i = [], 0
        kind = self.G.QPainterPath.ElementType
        while i < path.elementCount():
            e = path.elementAt(i)
            if e.type == kind.MoveToElement:
                out.append(f"M{e.x:.2f} {e.y:.2f}")
            elif e.type == kind.LineToElement:
                out.append(f"L{e.x:.2f} {e.y:.2f}")
            else:
                a, b = path.elementAt(i + 1), path.elementAt(i + 2)
                out.append(f"C{e.x:.2f} {e.y:.2f} {a.x:.2f} {a.y:.2f} {b.x:.2f} {b.y:.2f}")
                i += 2
            i += 1
        return "".join(out).replace(".00", ""), path.boundingRect()


def png(image) -> bytes:
    from PyQt6.QtCore import QBuffer, QByteArray, QIODevice
    data = QByteArray()
    buffer = QBuffer(data)
    buffer.open(QIODevice.OpenModeFlag.WriteOnly)
    image.save(buffer, "PNG")
    return bytes(data)


def bmp_entry(image) -> bytes:
    """An icon entry in the old format (32-bit, with an empty mask), which every part of Windows reads."""
    from PyQt6.QtGui import QImage
    im = image.convertToFormat(QImage.Format.Format_ARGB32).mirrored(False, True)
    w, h = im.width(), im.height()
    bits = im.constBits().asstring(im.sizeInBytes())
    mask = bytes(((w + 31) // 32 * 4) * h)
    return struct.pack("<LllHHLLllLL", 40, w, h * 2, 1, 32, 0, len(bits) + len(mask), 0, 0, 0, 0) + bits + mask


def write_ico(path: Path, images) -> None:
    blobs = [(im.width(), png(im) if im.width() >= 64 else bmp_entry(im)) for im in images]
    offset = 6 + 16 * len(blobs)
    entries, data = b"", b""
    for size, blob in blobs:
        dim = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHLL", dim, dim, 0, 0, 1, 32, len(blob), offset + len(data))
        data += blob
    path.write_bytes(struct.pack("<HHH", 0, 1, len(blobs)) + entries + data)


ICON_SIZES = (16, 20, 24, 32, 40, 48, 64, 96, 128, 256)


def svg_with(image) -> str:
    data = base64.b64encode(png(image)).decode()
    n = image.width()
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}">'
            f'<image width="{n}" height="{n}" href="data:image/png;base64,{data}"/></svg>\n')


def wordmark(art: Art, fill: str) -> str:
    d, box = art.outline("JBrowser")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box.x():.1f} {box.y():.1f} {box.width():.1f} {box.height():.1f}">'
            f'<path fill="{fill}" d="{d}"/></svg>\n')


def branding(art: Art) -> None:
    def save(name, image):
        path = BRANDING / name
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.suffix == ".bmp":
            image = image.convertToFormat(art.G.QImage.Format.Format_RGB888)
        if not image.save(str(path), None, 90 if path.suffix == ".jpg" else -1):
            raise SystemExit(f"could not write {path}")

    for n in (16, 22, 24, 32, 48, 64, 128, 256):
        save(f"default{n}.png", art.mark(n))
    write_ico(BRANDING / "firefox.ico", [art.mark(n) for n in ICON_SIZES])
    write_ico(BRANDING / "firefox64.ico", [art.mark(n) for n in ICON_SIZES])
    write_ico(BRANDING / "pbmode.ico", [art.mark(n, "incognito") for n in ICON_SIZES])
    write_ico(BRANDING / "document.ico", [art.document(n) for n in ICON_SIZES])
    write_ico(BRANDING / "document_pdf.ico", [art.document(n, "PDF") for n in ICON_SIZES])
    write_ico(BRANDING / "newtab.ico", [art.tile(n, "plus") for n in (16, 20, 24, 32, 48)])
    write_ico(BRANDING / "newwindow.ico", [art.tile(n, "window") for n in (16, 20, 24, 32, 48)])
    save("VisualElements_70.png", art.mark(70, pad=0.3))
    save("VisualElements_150.png", art.mark(150, pad=0.42))
    save("PrivateBrowsing_70.png", art.mark(142, "incognito", pad=0.3))
    save("PrivateBrowsing_150.png", art.mark(300, "incognito", pad=0.42))
    save("content/about.png", art.mark(256))
    save("content/about-logo.png", art.mark(192))
    save("content/about-logo@2x.png", art.mark(384))
    save("content/about-logo-private.png", art.mark(192, "incognito"))
    save("content/about-logo-private@2x.png", art.mark(384, "incognito"))
    (BRANDING / "content/about-logo.svg").write_text(svg_with(art.mark(192)), encoding="utf-8")
    (BRANDING / "content/document_pdf.svg").write_text(svg_with(art.document(96, "PDF")), encoding="utf-8")
    for name in ("about-wordmark.svg", "firefox-wordmark.svg"):
        (BRANDING / "content" / name).write_text(wordmark(art, "context-fill"), encoding="utf-8")
    save("../../base/content/jbrowser/welcome.png", art.mark(420))
    # Start menu and Store tiles.
    msix = {"Document44x44.png": art.document(44), "LargeTile.scale-200.png": art.mark(620, pad=0.5),
            "MedTile.scale-200.png": art.mark(300, pad=0.42), "SmallTile.scale-200.png": art.mark(142, pad=0.3),
            "Square150x150Logo.scale-200.png": art.mark(300, pad=0.42), "Square44x44Logo.scale-200.png": art.mark(88),
            "StoreLogo.scale-200.png": art.mark(100)}
    for name in ("Square44x44Logo.altform-lightunplated_targetsize-256.png",
                 "Square44x44Logo.altform-unplated_targetsize-256.png", "Square44x44Logo.targetsize-256.png"):
        msix[name] = art.mark(256)
    wide = art.blank(620, 300)
    p = art.painter(wide)
    art.put(p, art.master("mark"), 220, 60, 180)
    p.end()
    msix["Wide310x150Logo.scale-200.png"] = wide
    for name, image in msix.items():
        save(f"msix/Assets/{name}", image)
    # The installer: a tall picture on its first and last pages, a corner on the others, the small installer's ground.
    tall = art.blank(164, 314, "#e6e9f0")
    p = art.painter(tall)
    art.put(p, art.master("mark"), 27, 78, 110)
    art.text(p, "JBrowser", 82, 226, 25, INK, centre=True)
    p.end()
    save("wizWatermark.bmp", tall)
    corner = art.blank(150, 57, "#ffffff")
    p = art.painter(corner)
    art.put(p, art.master("mark"), 150 - 9 - 42, 7, 42)
    p.end()
    save("wizHeader.bmp", corner)
    save("wizHeaderRTL.bmp", corner.mirrored(True, False))
    ground = art.blank(1344, 822, "#e6e9f0")
    p = art.painter(ground)
    art.put(p, art.master("mark"), 850, 180, 640)
    p.end()
    save("stubinstaller/bgstub.jpg", ground)
    print("branding written")


def web_font(chars: str) -> bytes:
    """The heading font with only ``chars``, as WOFF (M+ 1p Heavy is 500 KB, most of it Japanese)."""
    data = FONT.read_bytes()
    count = struct.unpack(">H", data[4:6])[0]
    tables = {}
    for i in range(count):
        tag, _sum, offset, length = struct.unpack(">4sLLL", data[12 + 16 * i:28 + 16 * i])
        tables[tag.decode()] = data[offset:offset + length]

    # Characters -> glyphs (cmap format 4).
    cmap, glyph_of = tables["cmap"], {}
    for i in range(struct.unpack(">H", cmap[2:4])[0]):
        platform, _enc, offset = struct.unpack(">HHL", cmap[4 + 8 * i:12 + 8 * i])
        if platform == 3 and struct.unpack(">H", cmap[offset:offset + 2])[0] == 4:
            sub = cmap[offset:]
            n = struct.unpack(">H", sub[6:8])[0] // 2
            ends = struct.unpack(f">{n}H", sub[14:14 + 2 * n])
            starts = struct.unpack(f">{n}H", sub[16 + 2 * n:16 + 4 * n])
            deltas = struct.unpack(f">{n}H", sub[16 + 4 * n:16 + 6 * n])
            base = 16 + 6 * n
            ranges = struct.unpack(f">{n}H", sub[base:base + 2 * n])
            for c in map(ord, chars):
                s = next(k for k in range(n) if c <= ends[k])
                if c < starts[s]:
                    continue
                if ranges[s]:
                    at = base + 2 * s + ranges[s] + 2 * (c - starts[s])
                    g = struct.unpack(">H", sub[at:at + 2])[0]
                    g = (g + deltas[s]) & 0xFFFF if g else 0
                else:
                    g = (c + deltas[s]) & 0xFFFF
                if g:
                    glyph_of[c] = g
            break

    long_loca = struct.unpack(">h", tables["head"][50:52])[0]
    total = struct.unpack(">H", tables["maxp"][4:6])[0]
    loca = struct.unpack(f">{total + 1}{'L' if long_loca else 'H'}", tables["loca"][:(total + 1) * (4 if long_loca else 2)])
    loca = [x if long_loca else x * 2 for x in loca]

    def parts(glyph: bytes):
        """Where a composite glyph names the glyphs it's made of."""
        if len(glyph) < 10 or struct.unpack(">h", glyph[:2])[0] >= 0:
            return
        at = 10
        while True:
            flags, _g = struct.unpack(">HH", glyph[at:at + 4])
            yield at + 2
            at += 4 + (4 if flags & 1 else 2) + (2 if flags & 8 else 4 if flags & 64 else 8 if flags & 128 else 0)
            if not flags & 32:
                return

    old = [0]
    for g in glyph_of.values():
        if g not in old:
            old.append(g)
    glyphs = []
    for g in old:                                     # grows while composites are read
        body = bytearray(tables["glyf"][loca[g]:loca[g + 1]])
        for at in parts(bytes(body)):
            part = struct.unpack(">H", body[at:at + 2])[0]
            if part not in old:
                old.append(part)
            body[at:at + 2] = struct.pack(">H", old.index(part))
        glyphs.append(bytes(body) + b"\0" * (-len(body) % 4))

    hmetrics = struct.unpack(">H", tables["hhea"][34:36])[0]
    widths = []
    for g in old:
        k = min(g, hmetrics - 1)
        advance = tables["hmtx"][4 * k:4 * k + 2]
        lsb = tables["hmtx"][4 * g + 2:4 * g + 4] if g < hmetrics else tables["hmtx"][4 * hmetrics + 2 * (g - hmetrics):][:2]
        widths.append(advance + lsb)

    # Runs of neighbouring characters with neighbouring glyphs, then the closing 0xFFFF one.
    runs = []
    for c in sorted(glyph_of):
        g = old.index(glyph_of[c])
        if runs and c == runs[-1][1] + 1 and (g - c) & 0xFFFF == runs[-1][2]:
            runs[-1][1] = c
        else:
            runs.append([c, c, (g - c) & 0xFFFF])
    runs.append([0xFFFF, 0xFFFF, 1])
    n = len(runs)
    power = 1
    while power * 2 <= n:
        power *= 2
    sub = struct.pack(">HHHHHHH", 4, 16 + 8 * n, 0, 2 * n, 2 * power, power.bit_length() - 1, 2 * (n - power))
    sub += struct.pack(f">{n}H", *(r[1] for r in runs)) + b"\0\0" + struct.pack(f">{n}H", *(r[0] for r in runs))
    sub += struct.pack(f">{n}H", *(r[2] for r in runs)) + b"\0" * (2 * n)

    offsets, at = [0], 0
    for g in glyphs:
        at += len(g)
        offsets.append(at)
    out = {t: tables[t] for t in ("OS/2", "name", "cvt ", "fpgm", "prep", "gasp") if t in tables}
    out["head"] = tables["head"][:8] + b"\0\0\0\0" + tables["head"][12:50] + struct.pack(">h", 1) + tables["head"][52:]
    out["hhea"] = tables["hhea"][:34] + struct.pack(">H", len(old))
    out["maxp"] = tables["maxp"][:4] + struct.pack(">H", len(old)) + tables["maxp"][6:]
    out["hmtx"] = b"".join(widths)
    out["glyf"] = b"".join(glyphs)
    out["loca"] = struct.pack(f">{len(offsets)}L", *offsets)
    out["cmap"] = struct.pack(">HHHHL", 0, 1, 3, 1, 12) + sub
    out["post"] = struct.pack(">L", 0x00030000) + tables["post"][4:16] + b"\0" * 16

    def checksum(body: bytes) -> int:
        body += b"\0" * (-len(body) % 4)
        return sum(struct.unpack(f">{len(body) // 4}L", body)) & 0xFFFFFFFF

    names = sorted(out)
    size = 12 + 16 * len(names) + sum(len(out[t]) + (-len(out[t]) % 4) for t in names)
    offset = 44 + 20 * len(names)
    directory, bodies = b"", b""
    for t in names:
        packed = zlib.compress(out[t], 9)
        body = packed if len(packed) < len(out[t]) else out[t]
        directory += struct.pack(">4sLLLL", t.encode(), offset + len(bodies), len(body), len(out[t]), checksum(out[t]))
        bodies += body + b"\0" * (-len(body) % 4)
    return struct.pack(">4sLLHHLHHLLLLL", b"wOFF", 0x00010000, offset + len(bodies), len(names), 0, size, 1, 0,
                       0, 0, 0, 0, 0) + directory + bodies


def shadow(art: Art, image, softness: int, strength: float):
    """The soft shadow of a picture: its shape in dark blue, blurred by shrinking and growing it."""
    shape = art.G.QImage(image)
    p = art.painter(shape)
    p.setCompositionMode(p.CompositionMode.CompositionMode_SourceIn)
    p.fillRect(shape.rect(), art.G.QColor(20, 30, 70, round(255 * strength)))
    p.end()
    pad = softness * 3
    wide = art.blank(shape.width() + 2 * pad, shape.height() + 2 * pad)
    p = art.painter(wide)
    p.drawImage(pad, pad, shape)
    p.end()
    Q = art.C.Qt
    small = wide.scaled(max(2, wide.width() // softness), max(2, wide.height() // softness),
                        Q.AspectRatioMode.IgnoreAspectRatio, Q.TransformationMode.SmoothTransformation)
    for _ in range(2):
        small = small.scaled(small.width() * 2, small.height() * 2, Q.AspectRatioMode.IgnoreAspectRatio,
                             Q.TransformationMode.SmoothTransformation)
    return small.scaled(wide.width(), wide.height(), Q.AspectRatioMode.IgnoreAspectRatio,
                        Q.TransformationMode.SmoothTransformation), pad


def social(art: Art, shot: Path, w: int = 1280, h: int = 640):
    """The picture shown when someone shares a link: the mark in front of a real window."""
    image = art.blank(w, h, "#e3e7ef")
    p = art.painter(image)
    window = art.G.QImage(str(shot)).scaledToWidth(1010, art.C.Qt.TransformationMode.SmoothTransformation)
    card = art.blank(window.width(), window.height())
    q = art.painter(card)
    path = art.G.QPainterPath()
    path.addRoundedRect(art.C.QRectF(card.rect()), 15, 15)
    q.setClipPath(path)
    q.drawImage(0, 0, window)
    q.setClipping(False)
    q.setPen(art.G.QPen(art.G.QColor(255, 255, 255, 120), 1.5))
    q.drawPath(path)
    q.end()
    x, y = 400, 168
    dark, pad = shadow(art, card, 18, 0.5)
    p.drawImage(x - pad, y - pad + 26, dark)
    p.drawImage(x, y, card)
    mark = art.mark(430)
    dark, pad = shadow(art, mark, 14, 0.6)
    p.drawImage(56 - pad, 172 - pad + 22, dark)
    p.drawImage(56, 172, mark)
    art.text(p, "JBrowser", 62, 112, 84, "#14161c")
    art.text(p, "Welcome to the internet - again.", 516, 112, 38, "#3f4654")
    p.end()
    return image


APP_GLYPHS = HERE.parent / "src/browser/base/content/jbrowser/glyphs"


def site(art: Art, repo: Path) -> None:
    """JBrowser's public repository: the website's icons and pictures."""
    icons = repo / "site/static/img/icons"
    icons.mkdir(parents=True, exist_ok=True)
    out = {repo / "site/static/img/logo.png": art.mark(96), repo / "site/static/img/logo@2x.png": art.mark(192)}
    for n in (16, 32, 48, 96, 192, 512):
        out[icons / f"icon-{n}.png"] = art.mark(n)
    touch = art.blank(180, 180, "#eef0f4")
    p = art.painter(touch)
    art.put(p, art.master("mark"), 18, 18, 144)
    p.end()
    out[icons / "apple-touch-icon.png"] = touch
    maskable = art.blank(512, 512, "#eef0f4")
    p = art.painter(maskable)
    art.put(p, art.master("mark"), 96, 96, 320)
    p.end()
    out[icons / "icon-maskable-512.png"] = maskable
    for path, image in out.items():
        path.write_bytes(png(image))
    art.mark(480).save(str(repo / "site/static/img/mark.webp"), "webp", 86)
    glyphs = repo / "site/static/img/glyphs"
    glyphs.mkdir(exist_ok=True)
    for name in ("home", "work", "incognito"):
        (glyphs / f"{name}.png").write_bytes((APP_GLYPHS / f"{name}.png").read_bytes())
    sheet = art.blank(TURN_SIZE * 4, TURN_SIZE * 4)
    p = art.painter(sheet)
    for i, yaw in enumerate(TURN):
        p.drawImage(i % 4 * TURN_SIZE, i // 4 * TURN_SIZE, art.G.QImage(str(MASTERS / f"turn/{yaw}.png")))
    p.end()
    sheet.save(str(repo / "site/static/img/turn.webp"), "webp", 82)
    still = art.G.QImage(str(MASTERS / "turn/-16.png"))
    still.save(str(repo / "site/static/img/turn-still.webp"), "webp", 88)
    shots = repo / "site/static/img/shots"
    if (shots / "home-2400.webp").exists():
        social(art, shots / "home-2400.webp").save(str(shots / "og-image.jpg"), "jpg", 90)
    fonts = repo / "site/static/fonts"
    fonts.mkdir(parents=True, exist_ok=True)
    text = "".join(map(chr, range(32, 127))) + "\u00a0\u00b7\u00d7\u00e9\u2013\u2014\u2018\u2019\u201c\u201d\u2026"
    (fonts / "mplus-1p-heavy.woff").write_bytes(web_font(text))
    (fonts / "mplus-license.txt").write_bytes((HERE / "fonts/mplus-license.txt").read_bytes())
    print("website pictures written")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--render", nargs="*", metavar="NAME", help="render the masters first (all, or the ones named)")
    ap.add_argument("--turn", action="store_true", help="render the website's turning mark")
    ap.add_argument("--site", type=Path, metavar="DIR")
    args = ap.parse_args()
    if args.render is not None:
        render(args.render)
    if args.turn:
        turn()
        return 0
    art = Art()
    site(art, args.site) if args.site else branding(art)
    return 0


if __name__ == "__main__":
    sys.exit(main())
