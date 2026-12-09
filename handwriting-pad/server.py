#!/usr/bin/env python3
"""手書きパッド サーバー

コンピュータで実行し、同じ Wi-Fi の iPad から Safari で接続して使います。

    python3 server.py            # ポート 8765 で起動
    python3 server.py --port 9000

起動すると表示される URL を iPad の Safari で開いてください。
コンピュータ側の操作画面は http://localhost:8765/admin です。
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import itertools
import json
import os
import queue
import re
import socket
import sys
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

from handwriting import SampleStore, recognize, synthesize

try:
    from engine import Engine
except ImportError:  # numpy がなくても、学習した文字だけで動かす
    class Engine:  # type: ignore[no-redef]
        def __init__(self, store, font_path=None, use_font=True):
            import threading
            self.store = store
            self.font = type("NoFont", (), {"ready": threading.Event(), "error": "numpy がないため、書き癖の推定は使えません(pip install -r requirements.txt)", "__len__": lambda s: 0})()
            self.font.ready.set()

        def synthesize(self, text, variation=0.5, seed=None):
            return synthesize(text, self.store, variation, seed)

        def recognize(self, strokes, grid=None):
            return recognize(strokes, self.store, grid)

        def status(self):
            return {"font_chars": 0, "font_loading": False, "font_error": self.font.error, "style": {}}

ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(ROOT, "static")
MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webmanifest": "application/manifest+json",
}
MAX_BODY = 30 * 1024 * 1024


# ---------------------------------------------------------------------------
# リアルタイム配信 (Server-Sent Events)
# ---------------------------------------------------------------------------


class Hub:
    def __init__(self):
        self.lock = threading.Lock()
        self.clients: dict[int, tuple[str, queue.Queue]] = {}
        self.ids = itertools.count(1)

    def join(self, role):
        cid = next(self.ids)
        q: queue.Queue = queue.Queue(maxsize=500)
        with self.lock:
            self.clients[cid] = (role, q)
        self.status_changed()
        return cid, q

    def leave(self, cid):
        with self.lock:
            self.clients.pop(cid, None)
        self.status_changed()

    def counts(self):
        with self.lock:
            roles = [r for r, _ in self.clients.values()]
        return {"pads": roles.count("pad"), "admins": roles.count("admin")}

    def send(self, role, event, data):
        """role ('pad' / 'admin' / None=全員) へイベントを送る。送れた数を返す。"""
        with self.lock:
            targets = [q for r, q in self.clients.values() if role is None or r == role]
        for q in targets:
            try:
                q.put_nowait((event, data))
            except queue.Full:
                pass
        return len(targets)

    def status_changed(self):
        self.send(None, "status", self.counts())


# ---------------------------------------------------------------------------
# コンピュータ操作(任意: pyautogui / pyperclip がある場合のみ)
# ---------------------------------------------------------------------------

PC_KEYS = {
    "enter": "enter", "backspace": "backspace", "tab": "tab", "escape": "esc",
    "left": "left", "right": "right", "up": "up", "down": "down", "space": "space",
}
PC_HOTKEYS = {"copy": "c", "paste": "v", "undo": "z", "selectall": "a", "save": "s"}


class PcControl:
    def __init__(self, enabled):
        self.enabled = enabled
        self.error = None
        self.gui = self.clip = None
        if not enabled:
            self.error = "PC 操作は無効です(--pc-control を付けて起動すると有効になります)"
            return
        try:
            import pyautogui  # type: ignore
            import pyperclip  # type: ignore

            pyautogui.FAILSAFE = True
            self.gui, self.clip = pyautogui, pyperclip
        except Exception as e:  # noqa: BLE001
            self.enabled = False
            self.error = f"pyautogui / pyperclip が使えません: {e}(pip install pyautogui pyperclip)"

    @property
    def mod(self):
        return "command" if sys.platform == "darwin" else "ctrl"

    def run(self, action, text=""):
        if not self.enabled:
            raise RuntimeError(self.error)
        if action == "type":
            # 日本語も入力できるよう、クリップボード経由で貼り付ける
            self.clip.copy(text)
            self.gui.hotkey(self.mod, "v")
        elif action in PC_KEYS:
            self.gui.press(PC_KEYS[action])
        elif action in PC_HOTKEYS:
            self.gui.hotkey(self.mod, PC_HOTKEYS[action])
        else:
            raise ValueError(f"未対応の操作です: {action}")


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------


class App:
    def __init__(self, data_dir, pc_control, sim=None, window_title="ClassRoom|MetaMoJi", input_kind="pen", use_font=True):
        self.data_dir = data_dir
        self.store = SampleStore(os.path.join(data_dir, "samples.json"))
        self.engine = Engine(self.store, os.path.join(data_dir, "strokefont.json.gz"), use_font=use_font)
        self.hub = Hub()
        self.pc = PcControl(pc_control)
        self.pages_dir = os.path.join(data_dir, "pages")
        try:
            from printsheet.controller import PrintController
            self.printer = PrintController(self.engine, lambda ev, d: self.hub.send(None, ev, d),
                                           sim_image=sim, window_title=window_title, injector=input_kind)
        except ImportError as e:
            self.printer = None
            self.printer_error = f"プリント機能には追加のライブラリが必要です: pip install -r requirements.txt ({e})"


COMMANDS = {"clear", "undo", "redo", "prev_page", "next_page", "new_page", "save", "newline", "grid", "train_end"}


def make_handler(app: App):
    class Handler(BaseHTTPRequestHandler):
        server_version = "HandwritingPad/1.0"

        def log_message(self, fmt, *args):  # 静かに
            if os.environ.get("HWPAD_DEBUG"):
                super().log_message(fmt, *args)

        # ----- 共通 -----
        def _json(self, obj, code=200):
            body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _body(self):
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_BODY:
                raise ValueError("データが大きすぎます")
            raw = self.rfile.read(n) if n else b"{}"
            return json.loads(raw.decode("utf-8") or "{}")

        def _static(self, name):
            path = os.path.normpath(os.path.join(STATIC, name))
            if not path.startswith(STATIC + os.sep) or not os.path.isfile(path):
                return self._json({"error": "not found"}, 404)
            with open(path, "rb") as f:
                body = f.read()
            self.send_response(200)
            self.send_header("Content-Type", MIME.get(os.path.splitext(path)[1], "application/octet-stream"))
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(body)

        # ----- GET -----
        def do_GET(self):
            u = urlparse(self.path)
            p = u.path
            try:
                if p in ("/", "/pad"):
                    return self._static("pad.html")
                if p == "/admin":
                    return self._static("admin.html")
                if p == "/print":
                    return self._static("print.html")
                if p == "/api/print/status":
                    if not app.printer:
                        return self._json({"available": False, "error": app.printer_error})
                    return self._json(app.printer.status())
                if p.startswith("/static/"):
                    return self._static(p[len("/static/"):])
                if p == "/events":
                    return self._events(parse_qs(u.query).get("role", ["pad"])[0])
                if p == "/api/samples":
                    return self._json({"samples": app.store.summary(), **app.hub.counts(),
                                       "pc_control": app.pc.enabled, "pc_error": app.pc.error})
                m = re.fullmatch(r"/api/samples/(.+)", p)
                if m:
                    ch = unquote(m.group(1))
                    return self._json({"char": ch, "samples": app.store.get(ch)})
                if p == "/api/style":
                    return self._json(app.engine.status())
                if p == "/api/status":
                    return self._json(app.hub.counts())
                return self._json({"error": "not found"}, 404)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _events(self, role):
            role = role if role in ("pad", "admin") else "pad"
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()
            cid, q = app.hub.join(role)
            try:
                self.wfile.write(b"retry: 2000\n\n")
                self.wfile.write(f"event: status\ndata: {json.dumps(app.hub.counts())}\n\n".encode())
                self.wfile.flush()
                while True:
                    try:
                        event, data = q.get(timeout=15)
                        msg = f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
                    except queue.Empty:
                        msg = ": ping\n\n"
                    self.wfile.write(msg.encode("utf-8"))
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            finally:
                app.hub.leave(cid)

        # ----- POST -----
        def do_POST(self):
            p = urlparse(self.path).path
            try:
                body = self._body()
                handler = ROUTES.get(p)
                if not handler:
                    return self._json({"error": "not found"}, 404)
                return self._json(handler(body))
            except (ValueError, KeyError, RuntimeError) as e:
                return self._json({"error": str(e)}, 400)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception as e:  # noqa: BLE001
                traceback.print_exc()
                return self._json({"error": f"サーバーエラー: {e}"}, 500)

    # ----- API -----
    def api_sample(b):
        n = app.store.add(b["char"], b["strokes"])
        app.hub.send("admin", "samples", app.store.summary())
        return {"ok": True, "char": b["char"], "count": n}

    def api_delete_sample(b):
        idx = b.get("index")
        ok = app.store.delete(b["char"], None if idx is None else int(idx))
        app.hub.send("admin", "samples", app.store.summary())
        return {"ok": ok}

    def api_synthesize(b):
        text = str(b.get("text", ""))[:2000]
        glyphs = app.engine.synthesize(text, float(b.get("variation", 0.5)))
        return {"glyphs": glyphs, "missing": sorted({g["char"] for g in glyphs if g.get("fallback")}),
                "estimated": sorted({g["char"] for g in glyphs if g.get("estimated")})}

    def api_write(b):
        """コンピュータから iPad に手書きで書かせる。"""
        res = api_synthesize(b)
        payload = {
            "glyphs": res["glyphs"],
            "size": float(b.get("size", 56)),
            "speed": float(b.get("speed", 1.0)),
            "color": str(b.get("color", "#1a2a6c"))[:20],
            "newline": bool(b.get("newline", False)),
        }
        n = app.hub.send("pad", "write", payload)
        return {"ok": True, "pads": n, "missing": res["missing"], "estimated": res["estimated"]}

    def api_command(b):
        cmd = b.get("cmd")
        if cmd not in COMMANDS:
            raise ValueError(f"未対応のコマンド: {cmd}")
        return {"ok": True, "pads": app.hub.send("pad", "command", {"cmd": cmd})}

    def api_train(b):
        chars = [c for c in str(b.get("chars", "")) if not c.isspace()]
        if not chars:
            raise ValueError("学習させる文字を入力してください")
        reps = max(1, min(int(b.get("repeat", 2)), 10))
        return {"ok": True, "pads": app.hub.send("pad", "train", {"chars": chars, "repeat": reps})}

    def api_recognize(b):
        res = app.engine.recognize(b.get("strokes", []), b.get("grid"))
        if res.get("text"):
            app.hub.send("admin", "recognized", {"text": res["text"], "time": dt.datetime.now().strftime("%H:%M:%S")})
        return res

    def api_save_page(b):
        m = re.fullmatch(r"data:image/png;base64,(.+)", b.get("image", ""), re.S)
        if not m:
            raise ValueError("PNG データがありません")
        os.makedirs(app.pages_dir, exist_ok=True)
        name = "page-" + dt.datetime.now().strftime("%Y%m%d-%H%M%S") + ".png"
        with open(os.path.join(app.pages_dir, name), "wb") as f:
            f.write(base64.b64decode(m.group(1)))
        app.hub.send("admin", "saved", {"file": name})
        return {"ok": True, "file": os.path.join("data", "pages", name)}

    def api_pc(b):
        app.pc.run(str(b.get("action", "")), str(b.get("text", ""))[:5000])
        return {"ok": True}

    def _printer():
        if not app.printer:
            raise RuntimeError(app.printer_error)
        return app.printer

    def api_print_capture(b):
        return _printer().capture()

    def api_print_preview(b):
        return _printer().preview(int(b["capture_id"]), b.get("jobs", []), float(b.get("variation", 0.5)))

    def api_print_write(b):
        return _printer().write(int(b["plan_id"]), float(b.get("speed", 2.5)))

    def api_print_stop(b):
        return _printer().stop()

    def api_print_snapshot(b):
        from printsheet.controller import snapshot
        return {"image": snapshot(_printer())}

    ROUTES = {
        "/api/print/capture": api_print_capture,
        "/api/print/preview": api_print_preview,
        "/api/print/write": api_print_write,
        "/api/print/stop": api_print_stop,
        "/api/print/snapshot": api_print_snapshot,
        "/api/sample": api_sample,
        "/api/sample/delete": api_delete_sample,
        "/api/synthesize": api_synthesize,
        "/api/write": api_write,
        "/api/command": api_command,
        "/api/train": api_train,
        "/api/recognize": api_recognize,
        "/api/save_page": api_save_page,
        "/api/pc": api_pc,
    }
    return Handler


def lan_addresses():
    addrs = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        addrs.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            addrs.add(info[4][0])
    except OSError:
        pass
    return sorted(a for a in addrs if not a.startswith("127."))


def main():
    ap = argparse.ArgumentParser(description="iPad 手書きパッド サーバー")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--data", default=os.path.join(ROOT, "data"), help="学習データの保存先")
    ap.add_argument("--pc-control", action="store_true",
                    help="iPad から PC への文字入力・キー操作を許可する(pyautogui, pyperclip が必要)")
    ap.add_argument("--classroom-title", default="ClassRoom|MetaMoJi",
                    help="書き込む ClassRoom のウィンドウ名の一部(| で区切って複数指定)")
    ap.add_argument("--input", choices=["pen", "mouse"], default="pen", help="ClassRoom への入力方法")
    ap.add_argument("--sim", metavar="画像", help="ClassRoom の画面の代わりに画像ファイルを使う(試験用)")
    ap.add_argument("--no-font", action="store_true", help="骨格フォント(KanjiVG)を使わず、学習した文字だけで書く")
    args = ap.parse_args()

    app = App(args.data, args.pc_control, args.sim, args.classroom_title, args.input, use_font=not args.no_font)
    httpd = ThreadingHTTPServer((args.host, args.port), make_handler(app))
    httpd.daemon_threads = True

    print("=" * 60)
    print(" 手書きパッド サーバーを起動しました")
    print("-" * 60)
    for a in lan_addresses() or ["<このPCのIPアドレス>"]:
        print(f"  iPad (Safari) で開く : http://{a}:{args.port}/")
    print(f"  PC の操作画面         : http://localhost:{args.port}/admin")
    print(f"  プリントに書く        : /print (iPad・PC どちらからでも)")
    st = app.printer.status() if app.printer else {"available": False, "error": app.printer_error}
    print(f"  プリント機能          : {('有効 (' + str(st['backend']) + ' / 入力: ' + str(st['input']) + ')') if st['available'] else st['error']}")
    print(f"  学習データ            : {app.store.path}")
    app.engine.font.ready.wait(60)
    print(f"  骨格フォント          : " + (f"{len(app.engine.font)} 字(未学習の文字も書き癖から推定して書けます)" if len(app.engine.font) else str(app.engine.font.error)))
    print(f"  PC 操作               : {'有効' if app.pc.enabled else '無効'}" + ("" if app.pc.enabled or not args.pc_control else f"({app.pc.error})"))
    print("  終了するには Ctrl+C")
    print("=" * 60)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n終了します")


if __name__ == "__main__":
    main()
