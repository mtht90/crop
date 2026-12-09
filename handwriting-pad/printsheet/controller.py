"""プリントの読み取り → 記入欄の選択 → 筆跡の配置 → ClassRoom への書き込み をまとめる。

バックエンド
  windows : Windows で ClassRoom のウィンドウを撮影し、ペン入力で書く(本番)
  sim     : 画像ファイルを「画面」とみなし、書いた線をその画像に描く(試験・練習用)
"""

from __future__ import annotations

import base64
import itertools
import sys
import threading
import time

import cv2

from .detect import detect_regions, region_changed
from .layout import LayoutError, densify, layout


class SimScreen:
    """画像ファイルを ClassRoom の画面の代わりに使う。"""

    name = "シミュレーション"

    def __init__(self, path):
        img = cv2.imread(path)
        if img is None:
            raise FileNotFoundError(f"画像を開けません: {path}")
        self.path = path
        self.image = img

    def capture(self):
        return {"image": self.image.copy(), "origin": (0, 0), "title": f"シミュレーション ({self.path})"}

    def focus(self, cap):
        pass

    @staticmethod
    def escape_pressed():
        return False


class SimInjector:
    name = "シミュレーション"

    def __init__(self, screen: SimScreen, color=(150, 60, 20)):
        self.screen, self.color, self.last, self.width = screen, color, None, 1.6

    def hover(self, x, y):
        self.last = None

    def down(self, x, y, p):
        self.last = (x, y)

    def move(self, x, y, p):
        if self.last:
            th = max(1, int(round(self.width * (0.5 + p))))
            cv2.line(self.screen.image, (int(self.last[0]), int(self.last[1])), (int(x), int(y)), self.color, th, cv2.LINE_AA)
        self.last = (x, y)

    def up(self, x, y):
        self.last = None


def encode_jpeg(img, max_w=1800):
    h, w = img.shape[:2]
    scale = min(1.0, max_w / w)
    if scale < 1:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 82])
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


class PrintController:
    def __init__(self, store, notify, sim_image=None, window_title="ClassRoom|MetaMoJi", injector="pen"):
        self.store = store
        self.notify = notify
        self.lock = threading.Lock()
        self.ids = itertools.count(1)
        self.cap = None
        self.plans = {}
        self.job = None
        self.abort = threading.Event()
        self.error = None
        self.screen = self.inj = None
        self.escape = lambda: False
        try:
            if sim_image:
                self.screen = SimScreen(sim_image)
                self.inj = SimInjector(self.screen)
            elif sys.platform == "win32":
                from . import windows

                self.screen = windows.WindowsScreen(window_title)
                self.inj = windows.make_injector(injector)
                self.escape = windows.escape_pressed
            else:
                self.error = "ClassRoom への書き込みは Windows でのみ使えます(試すときは --sim 画像.png で起動)"
        except Exception as e:  # noqa: BLE001
            self.error = f"プリント機能を初期化できません: {e}"

    # ----- 状態 -----
    def status(self):
        return {
            "available": self.error is None,
            "error": self.error,
            "backend": getattr(self.screen, "name", None) or ("Windows" if self.screen else None),
            "input": getattr(self.inj, "name", None),
            "busy": bool(self.job and self.job.is_alive()),
        }

    def _need(self):
        if self.error:
            raise RuntimeError(self.error)

    # ----- 読み取り -----
    def capture(self):
        self._need()
        cap = self.screen.capture()
        cap["regions"] = detect_regions(cap["image"])
        cap["id"] = next(self.ids)
        with self.lock:
            self.cap = cap
            self.plans = {}
        h, w = cap["image"].shape[:2]
        return {"capture_id": cap["id"], "image": encode_jpeg(cap["image"]), "width": w, "height": h,
                "title": cap.get("title", ""), "regions": cap["regions"]}

    # ----- プレビュー -----
    def preview(self, capture_id, jobs, variation=0.5):
        self._need()
        cap = self.cap
        if not cap or cap["id"] != capture_id:
            raise RuntimeError("画面の読み取りが古くなっています。もう一度「読み取る」を押してください")
        results, all_strokes = [], []
        for j in jobs:
            rect = {k: float(j["rect"][k]) for k in ("x", "y", "w", "h")}
            v = j.get("vertical")
            try:
                res = layout(str(j.get("text", "")), self.store, rect,
                             vertical=None if v in (None, "auto") else bool(v),
                             size=float(j["size"]) if j.get("size") else None,
                             variation=variation, align=j.get("align", "auto"),
                             kind=j.get("kind", "box"), seed=int(time.time() * 1000) % 100000 + len(results))
            except LayoutError as e:
                results.append({"ok": False, "error": str(e), "label": j.get("label")})
                continue
            results.append({"ok": True, "size": res["size"], "vertical": res["vertical"], "label": j.get("label"),
                            "estimated": "".join(res["estimated"])})
            all_strokes.append({"rect": rect, "strokes": res["strokes"]})
        plan_id = next(self.ids)
        with self.lock:
            self.plans = {plan_id: {"capture_id": capture_id, "items": all_strokes}}
        return {"plan_id": plan_id, "results": results,
                "strokes": [[[round(p[0], 1), round(p[1], 1)] for p in s] for it in all_strokes for s in it["strokes"]]}

    # ----- 書き込み -----
    def write(self, plan_id, speed=2.5):
        self._need()
        if self.job and self.job.is_alive():
            raise RuntimeError("書き込み中です")
        plan = self.plans.get(plan_id)
        if not plan or not self.cap or plan["capture_id"] != self.cap["id"]:
            raise RuntimeError("プレビューが古くなっています。もう一度プレビューしてください")
        if not plan["items"]:
            raise RuntimeError("書く内容がありません")
        self.abort.clear()
        self.job = threading.Thread(target=self._run, args=(plan, max(0.2, float(speed))), daemon=True)
        self.job.start()
        return {"ok": True}

    def stop(self):
        self.abort.set()
        return {"ok": True}

    def _run(self, plan, speed):
        cap = self.cap
        ox, oy = cap["origin"]
        try:
            self.notify("print", {"state": "start"})
            self.screen.focus(cap)
            # 書く直前に、画面がスクロール等で変わっていないか確かめる
            now = self.screen.capture()["image"]
            if now.shape != cap["image"].shape:
                raise RuntimeError("ClassRoom のウィンドウの大きさが変わりました。もう一度読み取ってください")
            for it in plan["items"]:
                if region_changed(cap["image"], now, it["rect"]):
                    raise RuntimeError("画面が変わっています(スクロール・ページ移動など)。もう一度読み取ってください")

            strokes = densify([s for it in plan["items"] for s in it["strokes"]])
            total = len(strokes)
            t0 = time.perf_counter()
            base = strokes[0][0][2] if strokes else 0
            self._down_at = None
            for i, s in enumerate(strokes):
                pts = [(ox + p[0], oy + p[1], (p[2] - base) / 1000 / speed, p[3]) for p in s]
                self._wait(t0 + pts[0][2] - 0.02)
                self.inj.hover(pts[0][0], pts[0][1])
                time.sleep(0.012)
                self.inj.down(pts[0][0], pts[0][1], pts[0][3])
                self._down_at = pts[0][:2]
                for x, y, t, p in pts[1:]:
                    self._wait(t0 + t)
                    self.inj.move(x, y, p)
                    self._down_at = (x, y)
                time.sleep(0.008)
                self.inj.up(pts[-1][0], pts[-1][1])
                self._down_at = None
                if i % 5 == 0:
                    self.notify("print", {"state": "progress", "done": i + 1, "total": total})
            self.notify("print", {"state": "done", "total": total})
        except _Aborted:
            if getattr(self, "_down_at", None):
                self.inj.up(*self._down_at)  # 書きかけのペンを離す
            self.notify("print", {"state": "stopped"})
        except Exception as e:  # noqa: BLE001
            self.notify("print", {"state": "error", "error": str(e)})
        finally:
            with self.lock:
                self.plans = {}

    def _wait(self, until):
        while True:
            if self.abort.is_set() or self.escape():
                raise _Aborted()
            d = until - time.perf_counter()
            if d <= 0:
                return
            time.sleep(min(d, 0.004))


class _Aborted(Exception):
    pass


def snapshot(ctrl: PrintController):
    """シミュレーション画面の今の状態(書き込み結果の確認用)。"""
    if isinstance(ctrl.screen, SimScreen):
        return encode_jpeg(ctrl.screen.image)
    return None

