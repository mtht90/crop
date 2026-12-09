"""Windows 専用: ClassRoom のウィンドウを撮影し、ペン入力を送って書き込む。

- 画面の撮影 : Pillow の ImageGrab(DPI 対応のため物理ピクセルで扱う)
- ペン入力   : Windows 10 (1809) 以降の合成ポインター API
               CreateSyntheticPointerDevice / InjectSyntheticPointerInput
               (Apple Pencil と同じ「ペン」として届くので、筆圧も伝わる)
- マウス入力 : ペン入力が使えない場合の予備(SendInput)

書いている途中で Esc キーを押すと、すぐに止まります。
"""

from __future__ import annotations

import ctypes
import sys
import time
from ctypes import wintypes

if sys.platform != "win32":  # pragma: no cover - Windows 以外では読み込まない
    raise ImportError("Windows 専用です")

user32 = ctypes.WinDLL("user32", use_last_error=True)
dwmapi = ctypes.WinDLL("dwmapi")

# 画面の拡大率(125% など)があっても、撮影とペン入力の座標をそろえる
try:
    user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))  # PER_MONITOR_AWARE_V2
except Exception:  # noqa: BLE001
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:  # noqa: BLE001
        user32.SetProcessDPIAware()


# ---------------------------------------------------------------------------
# ウィンドウ
# ---------------------------------------------------------------------------

EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)


def list_windows():
    out = []

    def cb(hwnd, _):
        if user32.IsWindowVisible(hwnd) and not user32.IsIconic(hwnd):
            n = user32.GetWindowTextLengthW(hwnd)
            if n:
                buf = ctypes.create_unicode_buffer(n + 1)
                user32.GetWindowTextW(hwnd, buf, n + 1)
                out.append((hwnd, buf.value))
        return True

    user32.EnumWindows(EnumWindowsProc(cb), 0)
    return out


def find_window(title_part):
    keys = [k.strip().lower() for k in title_part.split("|") if k.strip()]
    for hwnd, title in list_windows():
        if any(k in title.lower() for k in keys):
            return hwnd, title
    return None, None


def window_rect(hwnd):
    r = wintypes.RECT()
    DWMWA_EXTENDED_FRAME_BOUNDS = 9
    if dwmapi.DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, ctypes.byref(r), ctypes.sizeof(r)) != 0:
        user32.GetWindowRect(hwnd, ctypes.byref(r))
    return r.left, r.top, r.right, r.bottom


def bring_to_front(hwnd):
    SW_RESTORE = 9
    if user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, SW_RESTORE)
    # 前面に出す制限を回避するため、Alt キーを一瞬押してから切り替える
    user32.keybd_event(0x12, 0, 0, 0)
    user32.keybd_event(0x12, 0, 2, 0)
    user32.SetForegroundWindow(hwnd)
    time.sleep(0.25)


def escape_pressed():
    return bool(user32.GetAsyncKeyState(0x1B) & 0x8000)


class WindowsScreen:
    """ClassRoom のウィンドウを撮影する。"""

    def __init__(self, title="ClassRoom|MetaMoJi"):
        self.title = title

    def capture(self):
        import numpy as np
        from PIL import ImageGrab

        hwnd, title = find_window(self.title)
        if not hwnd:
            names = ", ".join(t for _, t in list_windows()[:15])
            raise RuntimeError(f"「{self.title}」のウィンドウが見つかりません。ClassRoom を開いてください。(開いているウィンドウ: {names})")
        bring_to_front(hwnd)
        l, t, r, b = window_rect(hwnd)
        img = ImageGrab.grab(bbox=(l, t, r, b), all_screens=True).convert("RGB")
        bgr = np.array(img)[:, :, ::-1].copy()
        return {"image": bgr, "origin": (l, t), "hwnd": hwnd, "title": title}

    def focus(self, cap):
        bring_to_front(cap["hwnd"])
        if window_rect(cap["hwnd"])[:2] != tuple(cap["origin"]):
            raise RuntimeError("ClassRoom のウィンドウが動きました。もう一度「読み取る」を押してください")


# ---------------------------------------------------------------------------
# ペン入力(合成ポインター)
# ---------------------------------------------------------------------------

PT_PEN = 3
POINTER_FEEDBACK_DEFAULT = 1
F_NEW, F_INRANGE, F_INCONTACT, F_FIRSTBUTTON, F_PRIMARY = 0x1, 0x2, 0x4, 0x10, 0x2000
F_DOWN, F_UPDATE, F_UP = 0x10000, 0x20000, 0x40000
PEN_MASK_PRESSURE = 0x1
CHANGE_NONE, CHANGE_FIRST_DOWN, CHANGE_FIRST_UP = 0, 1, 2


class POINTER_INFO(ctypes.Structure):
    _fields_ = [
        ("pointerType", wintypes.DWORD), ("pointerId", ctypes.c_uint32), ("frameId", ctypes.c_uint32),
        ("pointerFlags", ctypes.c_uint32), ("sourceDevice", wintypes.HANDLE), ("hwndTarget", wintypes.HWND),
        ("ptPixelLocation", wintypes.POINT), ("ptHimetricLocation", wintypes.POINT),
        ("ptPixelLocationRaw", wintypes.POINT), ("ptHimetricLocationRaw", wintypes.POINT),
        ("dwTime", wintypes.DWORD), ("historyCount", ctypes.c_uint32), ("InputData", ctypes.c_int32),
        ("dwKeyStates", wintypes.DWORD), ("PerformanceCount", ctypes.c_uint64), ("ButtonChangeType", ctypes.c_int),
    ]


class POINTER_PEN_INFO(ctypes.Structure):
    _fields_ = [
        ("pointerInfo", POINTER_INFO), ("penFlags", ctypes.c_uint32), ("penMask", ctypes.c_uint32),
        ("pressure", ctypes.c_uint32), ("rotation", ctypes.c_uint32), ("tiltX", ctypes.c_int32), ("tiltY", ctypes.c_int32),
    ]


class POINTER_TOUCH_INFO(ctypes.Structure):
    _fields_ = [
        ("pointerInfo", POINTER_INFO), ("touchFlags", ctypes.c_uint32), ("touchMask", ctypes.c_uint32),
        ("rcContact", wintypes.RECT), ("rcContactRaw", wintypes.RECT), ("orientation", ctypes.c_uint32), ("pressure", ctypes.c_uint32),
    ]


class _U(ctypes.Union):
    _fields_ = [("touchInfo", POINTER_TOUCH_INFO), ("penInfo", POINTER_PEN_INFO)]


class POINTER_TYPE_INFO(ctypes.Structure):
    _anonymous_ = ("u",)
    _fields_ = [("type", wintypes.DWORD), ("u", _U)]


class PenInjector:
    name = "ペン"

    def __init__(self):
        f = user32.CreateSyntheticPointerDevice
        f.restype = wintypes.HANDLE
        f.argtypes = [wintypes.DWORD, wintypes.ULONG, wintypes.DWORD]
        self.dev = f(PT_PEN, 1, POINTER_FEEDBACK_DEFAULT)
        if not self.dev:
            raise OSError(f"ペン入力を作れません(Windows 10 1809 以降が必要) err={ctypes.get_last_error()}")
        user32.InjectSyntheticPointerInput.argtypes = [wintypes.HANDLE, ctypes.POINTER(POINTER_TYPE_INFO), ctypes.c_uint32]

    def _send(self, x, y, flags, pressure=0.0, change=CHANGE_NONE):
        info = POINTER_TYPE_INFO()
        info.type = PT_PEN
        pi = info.penInfo.pointerInfo
        pi.pointerType = PT_PEN
        pi.pointerId = 0
        pi.pointerFlags = flags
        pi.ptPixelLocation = wintypes.POINT(int(round(x)), int(round(y)))
        pi.ButtonChangeType = change
        info.penInfo.penMask = PEN_MASK_PRESSURE
        info.penInfo.pressure = int(max(0.0, min(1.0, pressure)) * 1024)
        if not user32.InjectSyntheticPointerInput(self.dev, ctypes.byref(info), 1):
            raise OSError(f"ペン入力を送れませんでした err={ctypes.get_last_error()}")

    def hover(self, x, y):
        self._send(x, y, F_INRANGE | F_UPDATE)

    def down(self, x, y, p):
        self._send(x, y, F_INRANGE | F_INCONTACT | F_DOWN | F_PRIMARY | F_FIRSTBUTTON, p, CHANGE_FIRST_DOWN)

    def move(self, x, y, p):
        self._send(x, y, F_INRANGE | F_INCONTACT | F_UPDATE | F_PRIMARY | F_FIRSTBUTTON, p)

    def up(self, x, y):
        self._send(x, y, F_INRANGE | F_UP | F_PRIMARY, 0, CHANGE_FIRST_UP)
        self._send(x, y, F_UPDATE)  # ペンを画面から離す


# ---------------------------------------------------------------------------
# マウス入力(予備)
# ---------------------------------------------------------------------------


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]


class INPUT(ctypes.Structure):
    class _I(ctypes.Union):
        _fields_ = [("mi", MOUSEINPUT), ("pad", ctypes.c_byte * 32)]

    _anonymous_ = ("i",)
    _fields_ = [("type", wintypes.DWORD), ("i", _I)]


class MouseInjector:
    name = "マウス"
    MOVE, LDOWN, LUP, ABS, VDESK = 0x1, 0x2, 0x4, 0x8000, 0x4000

    def __init__(self):
        self.vx, self.vy = user32.GetSystemMetrics(76), user32.GetSystemMetrics(77)
        self.vw, self.vh = user32.GetSystemMetrics(78), user32.GetSystemMetrics(79)

    def _send(self, x, y, flags):
        inp = INPUT()
        inp.type = 0
        inp.mi.dx = int((x - self.vx) * 65535 / max(1, self.vw - 1))
        inp.mi.dy = int((y - self.vy) * 65535 / max(1, self.vh - 1))
        inp.mi.dwFlags = flags | self.ABS | self.VDESK | self.MOVE
        user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT))

    def hover(self, x, y):
        self._send(x, y, 0)

    def down(self, x, y, p):
        self._send(x, y, self.LDOWN)

    def move(self, x, y, p):
        self._send(x, y, 0)

    def up(self, x, y):
        self._send(x, y, self.LUP)


def make_injector(kind="pen"):
    if kind == "mouse":
        return MouseInjector()
    try:
        return PenInjector()
    except OSError:
        return MouseInjector()
