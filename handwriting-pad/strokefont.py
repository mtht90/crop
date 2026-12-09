"""筆順つきの骨格フォント(KanjiVG)を読み込む。

KanjiVG は漢字・かな・英数字 約 6700 字の「筆順どおりの線」のデータです。
(c) Ulrich Apel, CC BY-SA 3.0  https://kanjivg.tagaini.net/

    pip install kanjivg          # データを入れる
    python3 strokefont.py        # data/strokefont.json.gz を作る(サーバーも初回に自動で作ります)

このフォントに「あなたの書き癖」をかけることで、学習していない文字も
あなたの筆跡らしく書けるようにします(style.py)。
"""

from __future__ import annotations

import gzip
import json
import math
import os
import re
import sys
import threading

ROOT = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PATH = os.path.join(ROOT, "data", "strokefont.json.gz")
VIEWBOX = 109.0
_PATH_RE = re.compile(r'<path[^>]*\sd="([^"]+)"', re.S)
_TOKEN_RE = re.compile(r"[MmCcSsLlHhVvQqTtZz]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")


# ---------------------------------------------------------------------------
# SVG のパスを折れ線にする
# ---------------------------------------------------------------------------


def _bezier(p0, p1, p2, p3, n):
    out = []
    for i in range(1, n + 1):
        t = i / n
        u = 1 - t
        out.append((
            u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
            u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
        ))
    return out


def parse_path(d):
    """SVG の d 属性を、点のリストに変換する(1 本の筆画)。"""
    toks = _TOKEN_RE.findall(d)
    pts, i = [], 0
    cur = (0.0, 0.0)
    start = cur
    cmd = None
    last_ctrl = None

    def num():
        nonlocal i
        v = float(toks[i])
        i += 1
        return v

    while i < len(toks):
        if toks[i].isalpha():
            cmd = toks[i]
            i += 1
            if cmd in "Zz":
                pts.append(start)
                cur = start
                continue
        if cmd is None:
            break
        rel = cmd.islower()
        c = cmd.upper()
        ox, oy = cur if rel else (0.0, 0.0)
        if c == "M":
            cur = (ox + num(), oy + num())
            start = cur
            pts.append(cur)
            cmd = "l" if rel else "L"
            last_ctrl = None
        elif c == "L":
            cur = (ox + num(), oy + num())
            pts.append(cur)
            last_ctrl = None
        elif c == "H":
            cur = ((ox if rel else 0) + num(), cur[1])
            pts.append(cur)
            last_ctrl = None
        elif c == "V":
            cur = (cur[0], (oy if rel else 0) + num())
            pts.append(cur)
            last_ctrl = None
        elif c in "CS":
            if c == "C":
                c1 = (ox + num(), oy + num())
            else:
                c1 = (2 * cur[0] - last_ctrl[0], 2 * cur[1] - last_ctrl[1]) if last_ctrl else cur
            c2 = (ox + num(), oy + num())
            end = (ox + num(), oy + num())
            n = max(3, min(16, int(math.dist(cur, end) / 2.5) + 2))
            pts.extend(_bezier(cur, c1, c2, end, n))
            last_ctrl = c2
            cur = end
        elif c in "QT":
            if c == "Q":
                q = (ox + num(), oy + num())
            else:
                q = (2 * cur[0] - last_ctrl[0], 2 * cur[1] - last_ctrl[1]) if last_ctrl else cur
            end = (ox + num(), oy + num())
            c1 = (cur[0] + 2 / 3 * (q[0] - cur[0]), cur[1] + 2 / 3 * (q[1] - cur[1]))
            c2 = (end[0] + 2 / 3 * (q[0] - end[0]), end[1] + 2 / 3 * (q[1] - end[1]))
            pts.extend(_bezier(cur, c1, c2, end, 8))
            last_ctrl = q
            cur = end
        else:
            i += 1
    return pts


def parse_svg(text):
    """KanjiVG の SVG から、筆順どおりの筆画リスト(0〜1 の座標)を取り出す。"""
    sp = text.find("StrokePaths")
    body = text[sp:] if sp >= 0 else text
    end = body.find("StrokeNumbers")
    if end >= 0:
        body = body[:end]
    strokes = []
    for d in _PATH_RE.findall(body):
        pts = parse_path(d)
        if len(pts) >= 1:
            strokes.append([[round(x / VIEWBOX, 4), round(y / VIEWBOX, 4)] for x, y in pts])
    return strokes


# ---------------------------------------------------------------------------
# 作成と読み込み
# ---------------------------------------------------------------------------


def find_kanjivg_dir():
    for p in sys.path + [os.path.join(ROOT, "kanjivg")]:
        d = os.path.join(p, "kanji")
        if os.path.isfile(os.path.join(d, "03042.svg")):
            return d
    return None


def build(src_dir=None, out_path=DEFAULT_PATH):
    src_dir = src_dir or find_kanjivg_dir()
    if not src_dir:
        raise FileNotFoundError("KanjiVG が見つかりません。pip install kanjivg を実行してください")
    font = {}
    for name in os.listdir(src_dir):
        m = re.fullmatch(r"([0-9a-f]{5})\.svg", name)  # 異体字(-Kaisho など)は使わない
        if not m:
            continue
        ch = chr(int(m.group(1), 16))
        with open(os.path.join(src_dir, name), encoding="utf-8") as f:
            strokes = parse_svg(f.read())
        if strokes:
            font[ch] = strokes
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with gzip.open(out_path, "wt", encoding="utf-8") as f:
        json.dump({"source": "KanjiVG (CC BY-SA 3.0)", "glyphs": font}, f, ensure_ascii=False, separators=(",", ":"))
    return len(font)


SMALL_KANA = "ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ"


def _shrink_small_kana(glyphs):
    """骨格フォントの小書きのかな(ゃ・っ など)が大きめなので、マス目の下寄りに小さくする。"""
    for ch in SMALL_KANA:
        g = glyphs.get(ch)
        if not g:
            continue
        xs = [p[0] for s in g for p in s]
        ys = [p[1] for s in g for p in s]
        h = max(ys) - min(ys)
        if h <= 0.42:
            continue
        k = 0.38 / h
        cx, by = (min(xs) + max(xs)) / 2, max(ys)
        glyphs[ch] = [[[round(0.45 + (p[0] - cx) * k, 4), round(0.9 - (by - p[1]) * k, 4)] for p in s] for s in g]


class StrokeFont:
    """骨格フォント。初回はバックグラウンドで読み込む。"""

    def __init__(self, path=DEFAULT_PATH, autobuild=True):
        self.path = path
        self.glyphs: dict[str, list] = {}
        self.error = None
        self.ready = threading.Event()
        self._autobuild = autobuild

    def load(self):
        try:
            if not os.path.exists(self.path):
                if not self._autobuild or not find_kanjivg_dir():
                    raise FileNotFoundError(
                        "骨格フォントがありません(pip install kanjivg を実行すると、未学習の文字も書けるようになります)")
                build(out_path=self.path)
            with gzip.open(self.path, "rt", encoding="utf-8") as f:
                self.glyphs = json.load(f)["glyphs"]
            _shrink_small_kana(self.glyphs)
        except Exception as e:  # noqa: BLE001
            self.error = str(e)
        finally:
            self.ready.set()
        return self

    def load_async(self):
        threading.Thread(target=self.load, daemon=True).start()
        return self

    def get(self, ch):
        return self.glyphs.get(ch)

    def __contains__(self, ch):
        return ch in self.glyphs

    def __len__(self):
        return len(self.glyphs)


if __name__ == "__main__":
    n = build(sys.argv[1] if len(sys.argv) > 1 else None)
    print(f"{n} 文字の骨格フォントを作りました: {DEFAULT_PATH}")
