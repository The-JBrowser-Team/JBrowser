"""JBrowser's installer stub: Mozilla's 7-Zip self-extractor (other-licenses/7zstub/firefox/7zSD.Win32.sfx, 7-Zip
SFX, GNU LGPL) with JBrowser's icon and file details instead of Firefox's. The setup .exe people download is this
stub with the installer appended (browser/installer/windows/Makefile.in points at it), so this is what Windows
shows for the file: its icon, and "JBrowser Setup" by The JBrowser Team in its properties. Only resources change;
the program is Mozilla's.

    python dev/make_sfx_stub.py [--version 3.0.0.1] [--product-version "3.0 Preview 1"]

Writes src/other-licenses/7zstub/jbrowser/7zSD.Win32.sfx.
"""
from __future__ import annotations

import argparse
import ctypes
import ctypes.wintypes as wt
import os
import shutil
import struct
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
TREE = Path(os.environ.get("JB_TREE", r"C:\mozilla-source\firefox"))
STUB = TREE / "other-licenses" / "7zstub" / "firefox" / "7zSD.Win32.sfx"
OUT = REPO / "src" / "other-licenses" / "7zstub" / "jbrowser" / "7zSD.Win32.sfx"
ICON = REPO / "src" / "browser" / "branding" / "jbrowser" / "firefox.ico"
RT_ICON, RT_GROUP_ICON, RT_VERSION = 3, 14, 16
LANG = 1033

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
k32.BeginUpdateResourceW.restype = wt.HANDLE
k32.BeginUpdateResourceW.argtypes = [wt.LPCWSTR, wt.BOOL]
k32.UpdateResourceW.argtypes = [wt.HANDLE, ctypes.c_void_p, ctypes.c_void_p, wt.WORD, ctypes.c_void_p, wt.DWORD]
k32.EndUpdateResourceW.argtypes = [wt.HANDLE, wt.BOOL]
k32.LoadLibraryExW.restype = wt.HMODULE
k32.LoadLibraryExW.argtypes = [wt.LPCWSTR, wt.HANDLE, wt.DWORD]
ENUMNAME = ctypes.WINFUNCTYPE(wt.BOOL, wt.HMODULE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)
k32.EnumResourceNamesW.argtypes = [wt.HMODULE, ctypes.c_void_p, ENUMNAME, ctypes.c_void_p]


def resource_ids(path: Path, rtype: int) -> list[int]:
    """The numeric names of a type's resources (the stub's are all numbered)."""
    module = k32.LoadLibraryExW(str(path), None, 0x2 | 0x20)       # as a data file, image resources
    ids: list[int] = []

    def found(_m, _t, name, _l):
        if name < 0x10000:
            ids.append(name)
        return True

    k32.EnumResourceNamesW(module, rtype, ENUMNAME(found), None)
    k32.FreeLibrary(module)
    return ids


def pad4(b: bytes) -> bytes:
    return b + b"\0" * (-len(b) % 4)


def block(key: str, value: bytes = b"", text: bool = False, children: tuple[bytes, ...] = ()) -> bytes:
    """One VS_VERSIONINFO block (header, key, value, children), as the version resource format wants it."""
    body = pad4(struct.pack("<HHH", 0, 0, 0) + (key + "\0").encode("utf-16-le"))
    if value:
        body = pad4(body + value)
    for child in children:
        body = pad4(body) + child
    value_length = len(value) // 2 if text else len(value)
    return struct.pack("<HHH", len(body), value_length, 1 if text else 0) + body[6:]


def version_resource(numbers: tuple[int, int, int, int], strings: dict[str, str]) -> bytes:
    ms = (numbers[0] << 16) | numbers[1]
    ls = (numbers[2] << 16) | numbers[3]
    fixed = struct.pack("<13I", 0xFEEF04BD, 0x00010000, ms, ls, ms, ls, 0x3F, 0, 0x40004, 1, 0, 0, 0)
    table = block("040904B0", children=tuple(block(k, (v + "\0").encode("utf-16-le"), text=True)
                                             for k, v in strings.items()))
    string_info = block("StringFileInfo", children=(table,))
    var_info = block("VarFileInfo", children=(block("Translation", struct.pack("<HH", 0x0409, 0x04B0)),))
    return block("VS_VERSION_INFO", fixed, children=(string_info, var_info))


def icon_resources(path: Path) -> tuple[list[bytes], bytes]:
    """An .ico file as RT_ICON images (numbered from 1) and the RT_GROUP_ICON directory pointing at them."""
    data = path.read_bytes()
    _reserved, kind, count = struct.unpack_from("<HHH", data, 0)
    if kind != 1:
        raise SystemExit(f"{path} is not an icon")
    images = []
    group = struct.pack("<HHH", 0, 1, count)
    for i in range(count):
        w, h, colours, reserved, planes, bits, size, offset = struct.unpack_from("<BBBBHHII", data, 6 + 16 * i)
        images.append(data[offset:offset + size])
        group += struct.pack("<BBBBHHIH", w, h, colours, reserved, planes, bits, size, i + 1)
    return images, group


def update(path: Path, changes: list[tuple[int, int, bytes | None]]) -> None:
    handle = k32.BeginUpdateResourceW(str(path), False)
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    keep = []
    for rtype, name, data in changes:
        buffer = ctypes.create_string_buffer(data, len(data)) if data is not None else None
        keep.append(buffer)
        if not k32.UpdateResourceW(handle, rtype, name, LANG, buffer, len(data) if data is not None else 0):
            k32.EndUpdateResourceW(handle, True)
            raise ctypes.WinError(ctypes.get_last_error())
    if not k32.EndUpdateResourceW(handle, False):
        raise ctypes.WinError(ctypes.get_last_error())


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", default="3.0.0.1", help="numeric file version, a.b.c.d")
    parser.add_argument("--product-version", default="3.0 Preview 1")
    args = parser.parse_args()
    numbers = tuple(int(x) for x in args.version.split("."))
    if len(numbers) != 4:
        raise SystemExit("--version needs four numbers")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(STUB, OUT)
    images, group = icon_resources(ICON)
    changes: list[tuple[int, int, bytes | None]] = []
    # Firefox's icons out (all of them, whatever their number), JBrowser's in.
    for rid in resource_ids(OUT, RT_GROUP_ICON):
        changes.append((RT_GROUP_ICON, rid, None))
    for rid in resource_ids(OUT, RT_ICON):
        changes.append((RT_ICON, rid, None))
    for i, image in enumerate(images, 1):
        changes.append((RT_ICON, i, image))
    changes.append((RT_GROUP_ICON, 1, group))
    changes.append((RT_VERSION, 1, version_resource(numbers, {
        "CompanyName": "The JBrowser Team",
        "FileDescription": "JBrowser Setup",
        "FileVersion": args.version,
        "InternalName": "JBrowser Setup",
        "LegalCopyright": "The JBrowser Team. Self-extractor: 7-Zip by Igor Pavlov (GNU LGPL), with Mozilla's changes.",
        "OriginalFilename": "JBrowser Setup.exe",
        "ProductName": "JBrowser",
        "ProductVersion": args.product_version,
    })))
    update(OUT, changes)
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes): {len(images)} icons, version {args.version} "
          f"({args.product_version})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
