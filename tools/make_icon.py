"""Write assets/jbrowser.ico (16 to 256 px) from the logo's two pictures.

``assets/jbrowser.png`` is the mark as rendered in glass, ``assets/jbrowser-small.png`` a simpler drawing of it
with a wider J, which stays readable at 16 to 32 px.

Usage:  python tools/make_icon.py
"""
from __future__ import annotations

import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from PyQt6.QtCore import QBuffer, QByteArray, QIODevice  # noqa: E402
from PyQt6.QtGui import QGuiApplication  # noqa: E402

SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]


def build_ico(out: Path) -> None:
    from jbrowser.ui.icons import logo_pixmap

    blobs = []
    for size in SIZES:
        ba = QByteArray()
        buf = QBuffer(ba)
        buf.open(QIODevice.OpenModeFlag.WriteOnly)
        logo_pixmap(size).save(buf, "PNG")
        buf.close()
        blobs.append((size, bytes(ba)))
    offset = 6 + 16 * len(blobs)
    entries = b""
    data = b""
    for size, png in blobs:
        dim = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(png), offset + len(data))
        data += png
    out.write_bytes(struct.pack("<HHH", 0, 1, len(blobs)) + entries + data)
    print(f"Wrote {out} ({len(blobs)} sizes)")


if __name__ == "__main__":
    app = QGuiApplication(sys.argv)
    build_ico(ROOT / "assets" / "jbrowser.ico")