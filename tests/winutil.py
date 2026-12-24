"""Windows helpers for driving a test build: its windows (by process tree, never by title), real screen captures
and real mouse input. Input is only sent while one of the test build's own windows is in front."""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import time

user32 = ctypes.WinDLL("user32", use_last_error=True)
gdi32 = ctypes.WinDLL("gdi32")
kernel32 = ctypes.WinDLL("kernel32")
user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))          # per-monitor v2: real pixels everywhere

user32.GetForegroundWindow.restype = wt.HWND
user32.GetWindowDC.restype = wt.HDC
user32.GetDC.restype = wt.HDC
gdi32.CreateCompatibleDC.restype = wt.HDC
gdi32.CreateCompatibleDC.argtypes = [wt.HDC]
gdi32.CreateDIBSection.restype = wt.HBITMAP
gdi32.CreateDIBSection.argtypes = [wt.HDC, ctypes.c_void_p, wt.UINT, ctypes.POINTER(ctypes.c_void_p), wt.HANDLE,
                                   wt.DWORD]
gdi32.SelectObject.restype = wt.HGDIOBJ
gdi32.SelectObject.argtypes = [wt.HDC, wt.HGDIOBJ]
gdi32.BitBlt.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wt.HDC, ctypes.c_int,
                         ctypes.c_int, wt.DWORD]
gdi32.DeleteObject.argtypes = [wt.HGDIOBJ]
gdi32.DeleteDC.argtypes = [wt.HDC]
user32.ReleaseDC.argtypes = [wt.HWND, wt.HDC]
user32.GetDC.argtypes = [wt.HWND]
user32.SetForegroundWindow.argtypes = [wt.HWND]
user32.BringWindowToTop.argtypes = [wt.HWND]
user32.GetWindowRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT)]
user32.GetWindowThreadProcessId.argtypes = [wt.HWND, ctypes.POINTER(wt.DWORD)]
user32.IsWindowVisible.argtypes = [wt.HWND]
user32.GetClassNameW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [("dwSize", wt.DWORD), ("cntUsage", wt.DWORD), ("th32ProcessID", wt.DWORD),
                ("th32DefaultHeapID", ctypes.c_size_t), ("th32ModuleID", wt.DWORD), ("cntThreads", wt.DWORD),
                ("th32ParentProcessID", wt.DWORD), ("pcPriClassBase", ctypes.c_long), ("dwFlags", wt.DWORD),
                ("szExeFile", ctypes.c_wchar * 260)]


def tree(pid: int) -> set[int]:
    """``pid`` and all of its descendants."""
    snap = kernel32.CreateToolhelp32Snapshot(2, 0)
    entry = PROCESSENTRY32W()
    entry.dwSize = ctypes.sizeof(entry)
    parents: dict[int, int] = {}
    ok = kernel32.Process32FirstW(snap, ctypes.byref(entry))
    while ok:
        parents[entry.th32ProcessID] = entry.th32ParentProcessID
        ok = kernel32.Process32NextW(snap, ctypes.byref(entry))
    kernel32.CloseHandle(snap)
    found, grew = {pid}, True
    while grew:
        grew = False
        for child, parent in parents.items():
            if parent in found and child not in found:
                found.add(child)
                grew = True
    return found


def windows_of(pid: int, cls: str = "MozillaWindowClass") -> list[int]:
    """Visible top-level windows of class ``cls`` that belong to ``pid``'s process tree."""
    pids = tree(pid)
    out: list[int] = []

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def cb(hwnd, _lp):
        owner = wt.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        if owner.value in pids and user32.IsWindowVisible(hwnd):
            name = ctypes.create_unicode_buffer(256)
            user32.GetClassNameW(hwnd, name, 256)
            if name.value == cls:
                out.append(hwnd)
        return True

    user32.EnumWindows(cb, 0)
    return out


def rect(hwnd: int) -> tuple[int, int, int, int]:
    r = wt.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(r))
    return r.left, r.top, r.right - r.left, r.bottom - r.top


def owned_by(hwnd: int, pid: int) -> bool:
    owner = wt.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
    return owner.value in tree(pid)


import os  # noqa: E402

# JB_HEADLESS=1: the test builds run headless (no window at all): nothing is brought to the front and nothing is
# grabbed from the screen, so tests can run while someone uses the PC.
HEADLESS = bool(os.environ.get("JB_HEADLESS"))
# The test builds' processes (phase1_check.launch adds each): screen grabs are only taken while one of them is in
# front, so a grab never shows another program's window.
TEST_PIDS: set[int] = set()


def front(hwnd: int) -> None:
    if HEADLESS or not hwnd:
        return
    fg = user32.GetForegroundWindow()
    me = kernel32.GetCurrentThreadId()
    other = user32.GetWindowThreadProcessId(fg, None) if fg else 0
    attached = bool(other and other != me and user32.AttachThreadInput(me, other, True))
    user32.SetForegroundWindow(hwnd)
    user32.BringWindowToTop(hwnd)
    if attached:
        user32.AttachThreadInput(me, other, False)
    time.sleep(0.3)


def grab(x: int, y: int, w: int, h: int) -> tuple[bytes, int, int]:
    """What the screen shows in that rectangle (BGRA bytes, top-down). Black instead, if no test build is in front
    (headless, or someone else's window is): never a picture of another program."""
    fg = user32.GetForegroundWindow()
    if HEADLESS or w <= 0 or h <= 0 or not fg or not any(owned_by(fg, pid) for pid in TEST_PIDS):
        return bytes(max(w, 1) * max(h, 1) * 4), max(w, 1), max(h, 1)
    screen = user32.GetDC(None)
    mem = gdi32.CreateCompatibleDC(screen)

    class BITMAPINFOHEADER(ctypes.Structure):
        _fields_ = [("biSize", wt.DWORD), ("biWidth", ctypes.c_long), ("biHeight", ctypes.c_long),
                    ("biPlanes", wt.WORD), ("biBitCount", wt.WORD), ("biCompression", wt.DWORD),
                    ("biSizeImage", wt.DWORD), ("biXPelsPerMeter", ctypes.c_long),
                    ("biYPelsPerMeter", ctypes.c_long), ("biClrUsed", wt.DWORD), ("biClrImportant", wt.DWORD)]

    bmi = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), w, -h, 1, 32, 0, 0, 0, 0, 0, 0)
    bits = ctypes.c_void_p()
    dib = gdi32.CreateDIBSection(mem, ctypes.byref(bmi), 0, ctypes.byref(bits), None, 0)
    old = gdi32.SelectObject(mem, dib)
    gdi32.BitBlt(mem, 0, 0, w, h, screen, x, y, 0x00CC0020 | 0x40000000)   # SRCCOPY | CAPTUREBLT
    data = ctypes.string_at(bits, w * h * 4)
    gdi32.SelectObject(mem, old)
    gdi32.DeleteObject(dib)
    gdi32.DeleteDC(mem)
    user32.ReleaseDC(None, screen)
    return data, w, h


def save_png(path: str, data: bytes, w: int, h: int) -> None:
    from PyQt6.QtGui import QImage
    QImage(data, w, h, w * 4, QImage.Format.Format_RGB32).copy().save(path)


class INPUT(ctypes.Structure):
    class _U(ctypes.Union):
        class MOUSEINPUT(ctypes.Structure):
            _fields_ = [("dx", ctypes.c_long), ("dy", ctypes.c_long), ("mouseData", wt.DWORD),
                        ("dwFlags", wt.DWORD), ("time", wt.DWORD), ("dwExtraInfo", ctypes.c_size_t)]
        _fields_ = [("mi", MOUSEINPUT), ("pad", ctypes.c_byte * 32)]
    _anonymous_ = ("u",)
    _fields_ = [("type", wt.DWORD), ("u", _U)]


def _mouse(flags: int, x: int = 0, y: int = 0, data: int = 0) -> None:
    vx, vy = user32.GetSystemMetrics(76), user32.GetSystemMetrics(77)          # virtual screen origin
    vw, vh = user32.GetSystemMetrics(78), user32.GetSystemMetrics(79)
    inp = INPUT(type=0)
    inp.mi.dx = int((x - vx) * 65535 / max(1, vw - 1))
    inp.mi.dy = int((y - vy) * 65535 / max(1, vh - 1))
    inp.mi.mouseData = ctypes.c_ulong(data & 0xFFFFFFFF).value
    inp.mi.dwFlags = flags | 0x8000 | 0x4000                                   # ABSOLUTE | VIRTUALDESK
    user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT))


def in_front(pid: int) -> bool:
    """Is a window of the test build (process tree of ``pid``) the foreground window?"""
    fg = user32.GetForegroundWindow()
    return bool(fg) and owned_by(fg, pid)


def _guard(pid: int) -> None:
    fg = user32.GetForegroundWindow()
    if not fg or not owned_by(fg, pid):
        raise RuntimeError("the test build is not in front: no input sent")


def click(pid: int, x: int, y: int) -> None:
    _guard(pid)
    _mouse(0x0001, x, y)                     # MOVE
    time.sleep(0.05)
    _guard(pid)
    _mouse(0x0002, x, y)                     # LEFTDOWN
    _mouse(0x0004, x, y)                     # LEFTUP


def drag(pid: int, x1: int, y1: int, x2: int, y2: int, steps: int = 20) -> None:
    """Press at (x1, y1), move to (x2, y2) in steps, release: a real mouse drag."""
    _guard(pid)
    _mouse(0x0001, x1, y1)
    time.sleep(0.15)
    _guard(pid)
    _mouse(0x0002, x1, y1)                   # LEFTDOWN
    time.sleep(0.1)
    for i in range(1, steps + 1):
        _mouse(0x0001, x1 + (x2 - x1) * i // steps, y1 + (y2 - y1) * i // steps)
        time.sleep(0.02)
    time.sleep(0.1)
    _mouse(0x0004, x2, y2)                   # LEFTUP


def move(pid: int, x: int, y: int, steps: int = 1, start: tuple[int, int] | None = None) -> None:
    """Move the pointer (no button), in steps from ``start`` if given."""
    _guard(pid)
    x0, y0 = start or (x, y)
    for i in range(1, steps + 1):
        _mouse(0x0001, x0 + (x - x0) * i // steps, y0 + (y - y0) * i // steps)
        time.sleep(0.02)


def wheel(pid: int, x: int, y: int, notches: int) -> None:
    """Vertical wheel; positive scrolls down."""
    _guard(pid)
    _mouse(0x0001, x, y)
    for _ in range(abs(notches)):
        _guard(pid)
        _mouse(0x0800, x, y, -120 if notches > 0 else 120)                  # WHEEL
        time.sleep(0.03)


def hwheel(pid: int, x: int, y: int, notches: int) -> None:
    """Horizontal wheel (a touchpad's sideways swipe); positive scrolls right."""
    _guard(pid)
    _mouse(0x0001, x, y)
    for _ in range(abs(notches)):
        _guard(pid)
        _mouse(0x1000, x, y, 120 if notches > 0 else -120)                  # HWHEEL
        time.sleep(0.03)
