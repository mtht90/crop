"""少ない手本から「書き癖」を学び、骨格フォントのどの文字にもかける。

学ぶ癖(漢字・かな・英数字それぞれ。手本がない種類は全体の平均を使う)
  - 大きさ・縦横比・マス目の中の位置
  - 字の傾き(右上がり・右下がり)と斜体の強さ
  - 角の丸さ(線のなめらかさ)
  - 線の揺れの大きさ
  - 書く速さ・画と画の間の時間
  - 筆圧(平均・書き始め・書き終わり)

しくみ: 手本の文字と同じ文字の骨格を画ごとに対応させ、最小二乗法で
「骨格 → 手本」の変形(アフィン変換)を求める。その変形を分解して
癖の数値にし、手本ごとの値の中央値とばらつきを保存する。
"""

from __future__ import annotations

import math
import random
import statistics

import numpy as np

from handwriting import resample

K = 12  # 1 画あたりの対応点の数
CATEGORIES = ("kanji", "kana", "latin", "other")
DEFAULT = {
    "sx": 1.0, "sy": 1.0, "rot": 0.0, "shear": 0.0, "dx": 0.0, "dy": 0.0,
    "smooth": 1.0, "wobble": 0.006, "speed": 0.0022, "pause": 140.0,
    "p_mean": 0.5, "p_start": 0.8, "p_end": 0.7,
}
SPREAD_DEFAULT = {"sx": 0.04, "sy": 0.04, "rot": 0.03, "shear": 0.04, "dx": 0.015, "dy": 0.015}


def category(ch):
    o = ord(ch)
    if 0x3040 <= o <= 0x30FF:
        return "kana"
    if ch.isascii() and ch.isalnum() or 0xFF10 <= o <= 0xFF5A:
        return "latin"
    if 0x4E00 <= o <= 0x9FFF or 0x3400 <= o <= 0x4DBF or ch in "々〆":
        return "kanji"
    return "other"


def _pairs(base, user):
    """骨格と手本を画ごとに K 点ずつ対応させる。"""
    B, U = [], []
    for bs, us in zip(base, user):
        rb = resample([[p[0], p[1]] for p in bs], K)
        ru = resample([[p[0], p[1]] for p in us], K)
        B.extend(rb)
        U.extend(ru)
    return np.array(B, float), np.array(U, float)


def _center(strokes):
    pts = [q for s in strokes for q in resample([[p[0], p[1]] for p in s], K)]
    a = np.array(pts, float)
    return a.mean(axis=0)


def smooth_stroke(pts, amount):
    """角を丸める(移動平均を amount 回かける。端点は動かさない)。"""
    if amount <= 0 or len(pts) < 3:
        return pts
    a = np.array(pts, float)
    whole, frac = int(amount), amount - int(amount)
    for k in range(whole + (1 if frac > 0 else 0)):
        w = 1.0 if k < whole else frac
        b = a.copy()
        b[1:-1, :2] = (a[:-2, :2] + a[1:-1, :2] * 2 + a[2:, :2]) / 4
        a[1:-1, :2] = a[1:-1, :2] * (1 - w) + b[1:-1, :2] * w
    return a.tolist()


def _dense(strokes, step=0.012):
    out = []
    for s in strokes:
        L = sum(math.dist(s[i - 1][:2], s[i][:2]) for i in range(1, len(s)))
        n = max(2, int(L / step) + 1)
        out.append(resample([[p[0], p[1]] for p in s], n))
    return out


def _decompose(L):
    """2x2 の変形を、回転・横の大きさ・縦の大きさ・斜体(せん断)に分ける。"""
    a, b, c, d = L[0, 0], L[0, 1], L[1, 0], L[1, 1]
    sx = math.hypot(a, c)
    rot = math.atan2(c, a)
    cr, sr = math.cos(rot), math.sin(rot)
    k = cr * b + sr * d          # R^T L の (0,1)
    sy = -sr * b + cr * d        # R^T L の (1,1)
    return float(sx), float(sy), float(rot), float(k / sy) if sy else 0.0


def _compose(sx, sy, rot, shear):
    cr, sr = math.cos(rot), math.sin(rot)
    R = np.array([[cr, -sr], [sr, cr]])
    S = np.array([[sx, shear * sy], [0, sy]])
    return R @ S


def fit_one(base, user):
    """1 つの手本から癖の数値を求める。画数が違えば None。"""
    if len(base) != len(user) or not base:
        return None
    B, U = _pairs(base, user)
    cb, cu = _center(base), U.mean(axis=0)
    Bc, Uc = B - B.mean(axis=0), U - cu
    L, *_ = np.linalg.lstsq(Bc, Uc, rcond=None)
    L = L.T
    sx, sy, rot, shear = _decompose(L)
    if not (0.3 < sx < 2.5 and 0.3 < sy < 2.5):
        return None  # 対応が取れていない(崩し字・別の字形など)

    # 角の丸さ: 骨格をどれだけなめらかにすると手本に近いか
    best, best_s = 1e9, 0.0
    for s in (0.0, 1.0, 2.0, 3.0, 5.0):
        sm = [smooth_stroke(_dense([st])[0], s) for st in base]
        Bs, _ = _pairs(sm, user)
        pred = (Bs - Bs.mean(axis=0)) @ L.T + cu
        err = float(np.sqrt(((pred - U) ** 2).sum(axis=1).mean()))
        if err < best:
            best, best_s = err, s

    # 速さ・間・筆圧
    draw_ms, length, pauses, ps, p0, p1 = 0.0, 0.0, [], [], [], []
    for i, s in enumerate(user):
        if len(s) > 1:
            draw_ms += max(1.0, s[-1][2] - s[0][2])
            length += sum(math.dist(s[j - 1][:2], s[j][:2]) for j in range(1, len(s)))
        if i:
            pauses.append(max(0.0, s[0][2] - user[i - 1][-1][2]))
        pp = [p[3] for p in s]
        ps.extend(pp)
        n = max(1, len(pp) // 6)
        p0.append(statistics.mean(pp[:n]))
        p1.append(statistics.mean(pp[-n:]))
    pm = statistics.mean(ps) if ps else 0.5
    return {
        "sx": sx, "sy": sy, "rot": rot, "shear": shear,
        "dx": float(cu[0] - cb[0]), "dy": float(cu[1] - cb[1]),
        "smooth": best_s,
        "wobble": min(0.03, best * 0.35),
        "speed": length / draw_ms if draw_ms > 0 and length > 0 else DEFAULT["speed"],
        "pause": statistics.median(pauses) if pauses else DEFAULT["pause"],
        "p_mean": pm,
        "p_start": min(1.5, statistics.mean(p0) / pm) if pm > 0 else 0.8,
        "p_end": min(1.5, statistics.mean(p1) / pm) if pm > 0 else 0.7,
        "err": best,
    }


def _summarize(fits):
    med = {k: statistics.median(f[k] for f in fits) for k in DEFAULT}
    spread = {}
    for k, dflt in SPREAD_DEFAULT.items():
        if len(fits) >= 3:
            mad = statistics.median(abs(f[k] - med[k]) for f in fits) * 1.4826
            spread[k] = max(dflt * 0.5, min(mad, dflt * 3))
        else:
            spread[k] = dflt
    return {"params": med, "spread": spread, "n": len(fits)}


class StyleModel:
    """手本(SampleStore)と骨格フォントから書き癖を学ぶ。"""

    def __init__(self):
        self.styles = {}
        self.version = None

    def fit(self, store, font):
        fits = {c: [] for c in CATEGORIES}
        used = 0
        for ch, samples in store.samples.items():
            base = font.get(ch)
            if not base:
                continue
            for s in samples:
                f = fit_one(base, s["strokes"])
                if f:
                    fits[category(ch)].append(f)
                    used += 1
        everything = [f for v in fits.values() for f in v]
        overall = _summarize(everything) if everything else {"params": dict(DEFAULT), "spread": dict(SPREAD_DEFAULT), "n": 0}
        self.styles = {"all": overall}
        for c in CATEGORIES:
            if fits[c]:
                st = _summarize(fits[c])
                # 手本が少ない種類は、全体の癖と混ぜて安定させる
                w = min(1.0, st["n"] / 4)
                st["params"] = {k: overall["params"][k] * (1 - w) + st["params"][k] * w for k in DEFAULT}
                self.styles[c] = st
        self.used = used
        return self

    def summary(self):
        out = {}
        for c, st in self.styles.items():
            p = st["params"]
            out[c] = {
                "手本の数": st["n"],
                "大きさ": round((p["sx"] + p["sy"]) / 2, 2),
                "縦横比": round(p["sx"] / p["sy"], 2) if p["sy"] else 1,
                "傾き(度)": round(math.degrees(p["rot"]), 1),
                "斜体": round(p["shear"], 2),
                "丸み": p["smooth"],
                "揺れ": round(p["wobble"], 4),
                "速さ": round(p["speed"] * 1000, 2),
                "筆圧": round(p["p_mean"], 2),
            }
        return out

    def apply(self, ch, base, variation=0.5, rng=None):
        """骨格に書き癖をかけて、[x, y, t, p] のストロークを作る。"""
        rng = rng or random.Random()
        st = self.styles.get(category(ch)) or self.styles.get("all") or {"params": DEFAULT, "spread": SPREAD_DEFAULT}
        p, sp = st["params"], st["spread"]
        v = max(0.0, min(1.0, float(variation)))

        def jit(k):
            return p[k] + rng.gauss(0, sp.get(k, 0) * v)

        L = _compose(jit("sx"), jit("sy"), jit("rot"), jit("shear"))
        cb = _center(base)
        off = np.array([jit("dx"), jit("dy")])
        dense = [np.array(smooth_stroke(s, p["smooth"]), float) for s in _dense(base)]

        out, t = [], 0.0
        speed = max(0.0004, p["speed"]) * max(0.6, 1 + rng.gauss(0, 0.1 * v))
        wob = p["wobble"] * (0.4 + v)
        for i, s in enumerate(dense):
            q = (s - cb) @ L.T + cb + off
            # 線の揺れ: 筆画に沿ったゆるやかな波 + 画ごとの小さなずれ
            n = len(q)
            u = np.linspace(0, 1, n)
            for axis in (0, 1):
                f1, f2 = rng.uniform(0.6, 1.6), rng.uniform(1.8, 3.2)
                q[:, axis] += wob * (np.sin(2 * math.pi * (f1 * u + rng.random())) * 0.7
                                     + np.sin(2 * math.pi * (f2 * u + rng.random())) * 0.3)
                q[:, axis] += rng.gauss(0, wob * 0.6)
            if i:
                t += max(30.0, p["pause"] * max(0.4, 1 + rng.gauss(0, 0.25 * v)))
            seg = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
            # 筆圧: 書き始め → 中ほど → 書き終わり
            prof = np.interp(u, [0, 0.2, 0.8, 1], [p["p_start"], 1, 1, p["p_end"]]) * p["p_mean"]
            stroke = [[float(q[k, 0]), float(q[k, 1]), t + float(seg[k]) / speed, float(min(1, max(0.05, prof[k])))]
                      for k in range(n)]
            t = stroke[-1][2]
            out.append(stroke)
        return out
