"""学習した筆跡で、テキストを指定の枠の中に収まるように配置する。

横書き・縦書きの両方に対応する。縦書きでは右の列から左へ書き、
「、。」は右上に寄せ、「ー」「(」などは 90 度回転させる。
"""

from __future__ import annotations

import math

from handwriting import CHAR_PAUSE_MS, bbox, is_wide, synthesize

LINE_GAP = 1.3        # 横書きの行の間隔(文字サイズに対する比)
COL_GAP = 1.3         # 縦書きの列の間隔
VERTICAL_SHIFT = set("、。,.")
VERTICAL_ROTATE = set("ー－-〜~「」『』()（）[]［］【】…:：=＝")


class LayoutError(ValueError):
    pass


def _rotate90(strokes):
    """マス目の中心を軸に時計回りに 90 度回す(縦書きの「ー」など)。"""
    return [[[1 - p[1], p[0], p[2], p[3]] for p in s] for s in strokes]


def _lines_h(glyphs, max_w):
    """横書きで max_w(文字サイズ 1 単位)に収まるよう改行した行のリスト。"""
    lines, cur, x = [], [], 0.0
    for g in glyphs:
        if g.get("newline"):
            lines.append(cur)
            cur, x = [], 0.0
            continue
        adv = g["advance"]
        if cur and x + adv > max_w + 1e-6:
            lines.append(cur)
            cur, x = [], 0.0
            if g["char"] in (" ", "　"):
                continue
        cur.append(g)
        x += adv
    lines.append(cur)
    return lines


def _cols_v(glyphs, max_h):
    cols, cur = [], []
    per_col = max(1, int(max_h + 1e-6))
    for g in glyphs:
        if g.get("newline"):
            cols.append(cur)
            cur = []
            continue
        if len(cur) >= per_col:
            cols.append(cur)
            cur = []
        cur.append(g)
    cols.append(cur)
    return cols


def _fits(glyphs, rect_w, rect_h, size, vertical):
    if vertical:
        cols = _cols_v(glyphs, rect_h / size)
        return len(cols) * size * COL_GAP - (COL_GAP - 1) * size <= rect_w + 1e-6
    lines = _lines_h(glyphs, rect_w / size)
    if any(sum(g["advance"] for g in ln) > rect_w / size + 1e-6 for ln in lines):
        return False
    return len(lines) * size * LINE_GAP - (LINE_GAP - 1) * size <= rect_h + 1e-6


def layout(text, source, rect, vertical=None, size=None, variation=0.5,
           align="auto", min_size=10, max_size=None, seed=None, kind="box"):
    """テキストを rect={x,y,w,h}(画面のピクセル)の中に配置する。

    返り値: {"strokes": [[[x, y, t, p], ...], ...], "size", "vertical", "missing", "fallback"}
      strokes の座標は画面のピクセル、t は書き始めからのミリ秒。
    """
    text = text.rstrip("\n")
    if not text.strip():
        raise LayoutError("書く文字を入力してください")
    rx, ry, rw, rh = (float(rect[k]) for k in ("x", "y", "w", "h"))
    pad = max(4.0, min(rw, rh) * 0.12)
    iw, ih = rw - 2 * pad, rh - 2 * pad
    if iw < 6 or ih < 6:
        raise LayoutError("枠が小さすぎます")
    if vertical is None:
        vertical = rh > 1.8 * rw and all(is_wide(c) or c.isspace() for c in text)

    # source: engine.Engine(未学習の文字も推定できる)または SampleStore
    if hasattr(source, "synthesize"):
        glyphs = source.synthesize(text, variation, seed=seed)
    else:
        glyphs = synthesize(text, source, variation, seed=seed)
    missing = sorted({g["char"] for g in glyphs if g.get("fallback")})
    if missing:
        raise LayoutError("まだ学習していない文字があります: " + "".join(missing))
    if vertical:
        for g in glyphs:
            g["advance"] = 1.0
            if g["char"] in VERTICAL_ROTATE and g.get("strokes"):
                g["strokes"] = _rotate90(g["strokes"])
            elif g["char"] in VERTICAL_SHIFT and g.get("strokes"):
                g["strokes"] = [[[p[0] + 0.55, p[1] - 0.55, p[2], p[3]] for p in s] for s in g["strokes"]]

    # 枠に収まる最大の文字サイズを探す(1 行の枠では高さの 75% まで)
    cap = max_size or (ih * 0.78 if kind == "line" else min(ih, iw) * (0.75 if not vertical else 0.8))
    cap = min(cap, 140.0)
    if size:
        s = float(size)
        if not _fits(glyphs, iw, ih, s, vertical):
            raise LayoutError(f"文字サイズ {s:.0f}px では枠に入りません")
    else:
        lo, hi = float(min_size), max(float(min_size), cap)
        if not _fits(glyphs, iw, ih, lo, vertical):
            raise LayoutError("枠に入りきりません。文字を減らすか、広い範囲を指定してください")
        for _ in range(24):
            mid = (lo + hi) / 2
            if _fits(glyphs, iw, ih, mid, vertical):
                lo = mid
            else:
                hi = mid
        s = lo

    placed = []  # (glyph, ox, oy) 文字サイズ s で、左上の位置
    if vertical:
        cols = _cols_v(glyphs, ih / s)
        x = rx + rw - pad - s
        for col in cols:
            y = ry + pad
            for g in col:
                placed.append((g, x, y))
                y += s
            x -= s * COL_GAP
    else:
        lines = _lines_h(glyphs, iw / s)
        if align == "auto":
            # 1 行で収まる短い答えは枠の中央に、文章は左から書く
            align = "center" if kind == "box" and len(lines) == 1 else "left"
        total_h = len(lines) * s * LINE_GAP - (LINE_GAP - 1) * s
        if kind == "line":
            y = ry + rh - pad - total_h  # 下線のすぐ上にそろえる
        elif len(lines) == 1:
            y = ry + (rh - total_h) / 2  # 1 行なら上下の中央
        else:
            y = ry + pad
        for ln in lines:
            lw = sum(g["advance"] for g in ln) * s
            x = rx + pad + {"left": 0, "center": (iw - lw) / 2, "right": iw - lw}.get(align, 0)
            for g in ln:
                placed.append((g, x, y))
                x += g["advance"] * s
            y += s * LINE_GAP

    strokes, t = [], 0.0
    for g, ox, oy in placed:
        gs = g.get("strokes") or []
        if not gs:
            t += 80
            continue
        end = 0.0
        for st in gs:
            pts = [[ox + p[0] * s, oy + p[1] * s, t + p[2], p[3]] for p in st]
            end = max(end, pts[-1][2])
            strokes.append(pts)
        t = end + CHAR_PAUSE_MS
    estimated = sorted({g["char"] for g in glyphs if g.get("estimated")})
    return {"strokes": strokes, "size": round(s, 1), "vertical": bool(vertical), "missing": missing, "estimated": estimated}


def densify(strokes, step=2.0):
    """ペン入力を送るとき、点の間隔が開きすぎないように補間する。"""
    out = []
    for s in strokes:
        pts = [s[0]]
        for p in s[1:]:
            q = pts[-1]
            d = math.dist(p[:2], q[:2])
            n = int(d // step)
            for k in range(1, n):
                r = k / n
                pts.append([q[i] + (p[i] - q[i]) * r for i in range(4)])
            pts.append(p)
        out.append(pts)
    return out


def strokes_bbox(strokes):
    return bbox(strokes)
