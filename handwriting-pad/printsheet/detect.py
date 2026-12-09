"""プリント(ワークシート)の画像から、記入できる枠・下線・表のマスを見つける。

MetaMoJi ClassRoom のプリントは先生ごとに枠の形が違うので、決まった様式に頼らず
「罫線で囲まれた長方形」と「答えを書く下線」を画像処理で探す。

返す領域(dict):
  id      : 読み順の番号(1 から)
  x,y,w,h : 画像上の位置(ピクセル)
  kind    : "box"(枠・表のマス) / "line"(下線の上の記入欄)
  empty   : 中に何も書かれていなければ True
  vertical: 縦長の枠(縦書き向き)なら True
"""

from __future__ import annotations

import cv2
import numpy as np


def _binarize(gray):
    # 色付きの枠線(赤・青など)も拾えるよう、明るさの局所的な差で 2 値化する
    block = max(15, (min(gray.shape) // 40) | 1)
    return cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, block, 12)


def _to_gray(img):
    if img.ndim == 2:
        return img
    # 色の濃い線(彩度の高い色)も黒い線と同じくらい濃く扱う
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    sat_dark = 255 - (hsv[:, :, 1].astype(np.int16) * 2 // 3).clip(0, 255).astype(np.uint8)
    return np.minimum(gray, sat_dark)


def _line_masks(binary):
    h, w = binary.shape
    hk = max(20, w // 45)
    vk = max(20, h // 45)
    horiz = cv2.morphologyEx(binary, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (hk, 1)))
    vert = cv2.morphologyEx(binary, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, vk)))
    # 線の小さな切れ目をつなぐ
    horiz = cv2.dilate(horiz, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 3)))
    vert = cv2.dilate(vert, cv2.getStructuringElement(cv2.MORPH_RECT, (3, 5)))
    return horiz, vert


def _ink_ratio(content, x, y, w, h, inset):
    x0, y0, x1, y1 = x + inset, y + inset, x + w - inset, y + h - inset
    if x1 <= x0 or y1 <= y0:
        return 0.0
    roi = content[y0:y1, x0:x1]
    return float(np.count_nonzero(roi)) / roi.size


def _text_height(content):
    """印刷された文字の典型的な高さ(下線の記入欄の高さを決めるのに使う)。"""
    n, _, stats, _ = cv2.connectedComponentsWithStats(content, connectivity=8)
    hs = [s[3] for s in stats[1:] if 6 <= s[3] <= 120 and s[2] <= 150 and s[4] >= 8]
    return float(np.percentile(hs, 75)) if len(hs) >= 5 else 22.0


def detect_regions(img, min_w=24, min_h=18):
    """img: BGR(または グレー)の画像。記入欄のリストを返す。"""
    gray = _to_gray(img)
    H, W = gray.shape
    binary = _binarize(gray)
    horiz, vert = _line_masks(binary)
    lines = cv2.bitwise_or(horiz, vert)
    content = cv2.bitwise_and(binary, cv2.bitwise_not(cv2.dilate(lines, np.ones((3, 3), np.uint8))))

    regions = []

    # --- 1. 罫線で囲まれた長方形(枠・表のマス) ---
    free = cv2.bitwise_not(lines)
    n, _, stats, _ = cv2.connectedComponentsWithStats(free, connectivity=4)
    for i in range(1, n):
        x, y, w, h, area = (int(v) for v in stats[i])
        if w < min_w or h < min_h:
            continue
        if x <= 1 or y <= 1 or x + w >= W - 1 or y + h >= H - 1:
            continue  # 画像の端につながる部分は背景
        if w * h > 0.45 * W * H:
            continue
        if area / float(w * h) < 0.82:
            continue  # 長方形でない(中に別の枠がある等)
        regions.append({"x": x, "y": y, "w": w, "h": h, "kind": "box"})

    # --- 2. 答えを書く下線 ---
    text_h = _text_height(content)
    field_h = int(max(30, min(100, text_h * 2.0)))
    cnts, _ = cv2.findContours(horiz, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    for c in cnts:
        x, y, w, h = cv2.boundingRect(c)
        if w < max(50, 2.5 * text_h) or h > 12 or w > 0.9 * W:
            continue
        ly = y + h // 2
        # すでに見つけた枠の上辺・下辺なら除外
        on_box = any(
            abs(ly - r["y"]) < 8 or abs(ly - (r["y"] + r["h"])) < 8
            for r in regions
            if min(x + w, r["x"] + r["w"]) - max(x, r["x"]) > 0.5 * min(w, r["w"])
        )
        if on_box:
            continue
        # 縦線と接していたら枠の一部
        if np.count_nonzero(vert[max(0, y - field_h):y + h + 2, x:x + w]) > 6 * field_h:
            continue
        top = max(0, ly - field_h)
        regions.append({"x": x + 2, "y": top, "w": w - 4, "h": ly - top - 3, "kind": "line"})

    # --- 中身の判定と並べ替え ---
    for r in regions:
        inset = 4 if r["kind"] == "box" else 1
        ratio = _ink_ratio(content, r["x"], r["y"], r["w"], r["h"], inset)
        r["empty"] = ratio < 0.004
        r["ink"] = round(ratio, 4)
        r["vertical"] = r["kind"] == "box" and r["h"] > 1.8 * r["w"]

    # 上から下、同じ高さなら左から右(行のまとまりで並べる)
    regions.sort(key=lambda r: (r["y"] + r["h"] / 2))
    rows, cur = [], []
    for r in regions:
        if cur and r["y"] > max(c["y"] + c["h"] * 0.6 for c in cur):
            rows.append(cur)
            cur = []
        cur.append(r)
    if cur:
        rows.append(cur)
    ordered = [r for row in rows for r in sorted(row, key=lambda r: r["x"])]
    for i, r in enumerate(ordered, 1):
        r["id"] = i
    return ordered


def region_changed(before, after, rect, threshold=0.02):
    """書く直前に画面が変わっていないか(スクロール・ページ移動)を確かめる。"""
    x, y, w, h = (int(rect[k]) for k in ("x", "y", "w", "h"))
    pad = 6
    x0, y0 = max(0, x - pad), max(0, y - pad)
    a = before[y0:y + h + pad, x0:x + w + pad]
    b = after[y0:y + h + pad, x0:x + w + pad]
    if a.shape != b.shape or a.size == 0:
        return True
    diff = cv2.absdiff(_to_gray(a), _to_gray(b))
    return float(np.count_nonzero(diff > 40)) / diff.size > threshold
