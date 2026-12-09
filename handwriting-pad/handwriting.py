"""筆跡の学習・再現・認識エンジン(標準ライブラリのみ)

データ形式
----------
1 文字分の手書き(グリフ)は「ストロークのリスト」で、各ストロークは
[x, y, t, p] の点のリスト。
  x, y : 学習用マス目(正方形)を 1 とした座標(0〜1)
  t    : そのグリフを書き始めてからの経過ミリ秒
  p    : 筆圧(0〜1)

- 学習   : iPad で書いたサンプルを文字ごとに保存する(SampleStore)
- 再現   : 保存したサンプルを混ぜ合わせ、少しだけ揺らぎを加えて
           「その人が今書いたような」新しい筆跡を作る(synthesize)
- 認識   : 書かれたストロークを文字に切り分け、学習サンプルと照合して
           テキストに変換する(recognize)
"""

from __future__ import annotations

import json
import math
import os
import random
import tempfile
import threading
import time
import unicodedata

# ---------------------------------------------------------------------------
# 幾何ユーティリティ
# ---------------------------------------------------------------------------


def _path_length(pts):
    return sum(math.dist(pts[i - 1][:2], pts[i][:2]) for i in range(1, len(pts)))


def resample(pts, n):
    """点列を弧長に沿って n 点に等間隔で取り直す(t, p も線形補間)。"""
    if not pts:
        return []
    dims = len(pts[0])
    if len(pts) == 1 or n <= 1:
        return [list(pts[0]) for _ in range(max(n, 1))]
    total = _path_length(pts)
    if total <= 1e-9:
        # 点がほぼ動いていない(「点」の筆画)。時間方向に補間する。
        return [
            [pts[0][d] + (pts[-1][d] - pts[0][d]) * i / (n - 1) for d in range(dims)]
            for i in range(n)
        ]
    step = total / (n - 1)
    out = [list(pts[0])]
    acc = 0.0
    prev = list(pts[0])
    i = 1
    while i < len(pts) and len(out) < n - 1:
        cur = pts[i]
        seg = math.dist(prev[:2], cur[:2])
        if acc + seg >= step and seg > 0:
            r = (step - acc) / seg
            q = [prev[d] + (cur[d] - prev[d]) * r for d in range(dims)]
            out.append(q)
            prev = q
            acc = 0.0
        else:
            acc += seg
            prev = list(cur)
            i += 1
    while len(out) < n:
        out.append(list(pts[-1]))
    return out


def bbox(strokes):
    xs = [p[0] for s in strokes for p in s]
    ys = [p[1] for s in strokes for p in s]
    if not xs:
        return (0.0, 0.0, 0.0, 0.0)
    return (min(xs), min(ys), max(xs), max(ys))


def is_wide(ch):
    """全角(漢字・かな等)ならマス目どおり、半角なら字幅に合わせて詰める。"""
    return unicodedata.east_asian_width(ch) in ("W", "F")


def clean_strokes(strokes):
    """受信したストロークを [x, y, t, p] の float リストに整える。"""
    out = []
    for s in strokes or []:
        pts = []
        for p in s:
            if not isinstance(p, (list, tuple)) or len(p) < 2:
                continue
            x, y = float(p[0]), float(p[1])
            t = float(p[2]) if len(p) > 2 and p[2] is not None else 0.0
            pr = float(p[3]) if len(p) > 3 and p[3] is not None else 0.5
            if not (math.isfinite(x) and math.isfinite(y)):
                continue
            pts.append([x, y, t, min(max(pr, 0.0), 1.0)])
        if pts:
            out.append(pts)
    return out


# ---------------------------------------------------------------------------
# 学習サンプルの保存
# ---------------------------------------------------------------------------


class SampleStore:
    """文字ごとの手書きサンプルを JSON ファイルに保存する。"""

    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.samples: dict[str, list[dict]] = {}
        self._feature_cache: dict[str, list] = {}
        self.version = 0
        self.load()

    def load(self):
        with self.lock:
            if os.path.exists(self.path):
                with open(self.path, encoding="utf-8") as f:
                    data = json.load(f)
                self.samples = data.get("samples", {})
            self._feature_cache = {}

    def save(self):
        with self.lock:
            os.makedirs(os.path.dirname(os.path.abspath(self.path)), exist_ok=True)
            fd, tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(self.path)), suffix=".tmp")
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump({"version": 1, "samples": self.samples}, f, ensure_ascii=False)
            os.replace(tmp, self.path)

    def add(self, char, strokes):
        if not char or len(char) != 1:
            raise ValueError("1 文字ずつ登録してください")
        strokes = normalize_time(clean_strokes(strokes))
        if not strokes:
            raise ValueError("ストロークがありません")
        with self.lock:
            self.samples.setdefault(char, []).append(
                {"strokes": [[[round(v, 4) for v in p] for p in s] for s in strokes], "created": time.time()}
            )
            self._feature_cache.pop(char, None)
            self.version += 1
            self.save()
            return len(self.samples[char])

    def delete(self, char, index=None):
        with self.lock:
            if char not in self.samples:
                return False
            if index is None:
                del self.samples[char]
            else:
                lst = self.samples[char]
                if not 0 <= index < len(lst):
                    return False
                lst.pop(index)
                if not lst:
                    del self.samples[char]
            self._feature_cache.pop(char, None)
            self.version += 1
            self.save()
            return True

    def get(self, char):
        with self.lock:
            return [s["strokes"] for s in self.samples.get(char, [])]

    def summary(self):
        with self.lock:
            return {c: len(v) for c, v in sorted(self.samples.items())}

    def templates(self):
        """認識用の特徴量(キャッシュ付き)を (文字, 特徴量) のリストで返す。"""
        with self.lock:
            out = []
            for ch, lst in self.samples.items():
                if ch not in self._feature_cache:
                    self._feature_cache[ch] = [glyph_features(s["strokes"]) for s in lst]
                out.extend((ch, f) for f in self._feature_cache[ch])
            return out


def normalize_time(strokes):
    if not strokes:
        return strokes
    t0 = strokes[0][0][2]
    return [[[p[0], p[1], max(p[2] - t0, 0.0), p[3]] for p in s] for s in strokes]


# ---------------------------------------------------------------------------
# 筆跡の再現(合成)
# ---------------------------------------------------------------------------

SPACE_ADVANCE = 0.35
LETTER_GAP = 0.08
CHAR_PAUSE_MS = 140


def _blend(a, b, w):
    """同じ画数の 2 サンプルを重み w で混ぜる(筆跡の“平均的な揺らぎ”を作る)。"""
    out = []
    for sa, sb in zip(a, b):
        n = max(len(sa), len(sb), 2)
        n = min(n, 80)
        ra, rb = resample(sa, n), resample(sb, n)
        out.append([[pa[d] * (1 - w) + pb[d] * w for d in range(4)] for pa, pb in zip(ra, rb)])
    return out


def make_variant(samples, variation=0.5, rng=None):
    """学習済みサンプルから、毎回少しずつ違う新しい 1 文字を作る。"""
    rng = rng or random.Random()
    v = max(0.0, min(float(variation), 1.0))
    base = rng.choice(samples)
    strokes = [[list(p) for p in s] for s in base]

    # 同じ画数の別サンプルがあればブレンドする
    mates = [s for s in samples if s is not base and len(s) == len(base)]
    if mates and v > 0:
        strokes = _blend(strokes, rng.choice(mates), rng.uniform(0.0, 0.6) * min(1.0, v * 1.5))

    if v <= 0:
        return strokes

    x0, y0, x1, y1 = bbox(strokes)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    rot = math.radians(rng.gauss(0, 2.5 * v))
    scale = 1 + rng.gauss(0, 0.04 * v)
    shear = rng.gauss(0, 0.05 * v)
    dy_all = rng.gauss(0, 0.015 * v)
    amp = 0.012 * v
    fx, fy = rng.uniform(0.6, 1.6), rng.uniform(0.6, 1.6)
    ph1, ph2 = rng.uniform(0, 2 * math.pi), rng.uniform(0, 2 * math.pi)
    speed = max(0.6, 1 + rng.gauss(0, 0.1 * v))
    cr, sr = math.cos(rot), math.sin(rot)

    out = []
    for s in strokes:
        ox, oy = rng.gauss(0, 0.007 * v), rng.gauss(0, 0.007 * v)
        ns = []
        for x, y, t, p in s:
            dx, dy = x - cx, y - cy
            dx += shear * dy
            rx = (dx * cr - dy * sr) * scale
            ry = (dx * sr + dy * cr) * scale
            wx = amp * math.sin(2 * math.pi * fx * y + ph1)
            wy = amp * math.sin(2 * math.pi * fy * x + ph2)
            ns.append([cx + rx + wx + ox, cy + ry + wy + oy + dy_all, t / speed, min(1.0, max(0.05, p))])
        out.append(ns)
    return out


def synthesize(text, store: SampleStore, variation=0.5, seed=None, estimate=None):
    """テキストを学習した筆跡のグリフ列に変換する。

    estimate(ch, variation, rng): 学習していない文字を、書き癖から推定して作る関数(style.py)。
    返り値: [{"char", "advance", "strokes" | "fallback" | "newline", "estimated"?}]
    座標はマス目 1 = 文字サイズ。iPad 側で配置・アニメーションする。
    """
    rng = random.Random(seed)
    glyphs = []
    for ch in text:
        if ch == "\r":
            continue
        if ch == "\n":
            glyphs.append({"char": "\n", "newline": True, "advance": 0})
            continue
        if ch == " ":
            glyphs.append({"char": ch, "advance": SPACE_ADVANCE, "strokes": []})
            continue
        if ch == "　":
            glyphs.append({"char": ch, "advance": 1.0, "strokes": []})
            continue
        samples = store.get(ch)
        estimated = False
        if samples:
            strokes = make_variant(samples, variation, rng)
        else:
            strokes = estimate(ch, variation, rng) if estimate else None
            if not strokes:
                glyphs.append({"char": ch, "fallback": True, "advance": 1.0 if is_wide(ch) else 0.55})
                continue
            estimated = True
        if is_wide(ch):
            advance = 1.0
        else:
            # 半角文字は字幅に合わせて左に寄せ、詰めて並べる
            x0, _, x1, _ = bbox(strokes)
            strokes = [[[p[0] - x0 + 0.02, p[1], p[2], p[3]] for p in s] for s in strokes]
            advance = (x1 - x0) + 0.02 + LETTER_GAP * (1 + rng.gauss(0, 0.2 * variation))
        glyphs.append(
            {
                "char": ch,
                "advance": round(advance, 4),
                "strokes": [[[round(v, 4) for v in p] for p in s] for s in strokes],
                **({"estimated": True} if estimated else {}),
            }
        )
    return glyphs


# ---------------------------------------------------------------------------
# 文字認識
# ---------------------------------------------------------------------------

N_POINTS = 48


def glyph_features(strokes):
    """認識用の特徴量: 位置・大きさを正規化し、筆順どおりに並べた点列。"""
    strokes = [s for s in strokes if s]
    x0, y0, x1, y1 = bbox(strokes)
    w, h = x1 - x0, y1 - y0
    size = max(w, h, 1e-6)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    norm = [[((p[0] - cx) / size, (p[1] - cy) / size) for p in s] for s in strokes]

    # 画と画の間(ペンを上げた移動)も含めて 1 本の経路にして取り直す
    path = []
    for s in norm:
        path.extend(s)
    seq = [tuple(p[:2]) for p in resample([list(p) for p in path], N_POINTS)]
    cloud = []
    total = sum(max(_path_length(s), 1e-3) for s in norm)
    for s in norm:
        k = max(2, round(N_POINTS * max(_path_length(s), 1e-3) / total))
        cloud.extend(tuple(p[:2]) for p in resample([list(p) for p in s], k))
    aspect = math.log((w + 0.02 * size) / (h + 0.02 * size))
    return {"seq": seq, "cloud": cloud, "n": len(strokes), "aspect": aspect}


def _seq_distance(a, b):
    return sum(math.dist(p, q) for p, q in zip(a, b)) / len(a)


def _cloud_distance(a, b):
    """$P 認識器風の点群マッチング(筆順の違いに強い)。"""

    def greedy(pa, pb, start):
        n = len(pa)
        matched = [False] * len(pb)
        total = 0.0
        for k in range(n):
            i = (start + k) % n
            best, bj = 1e9, -1
            for j, q in enumerate(pb):
                if not matched[j]:
                    d = math.dist(pa[i], q)
                    if d < best:
                        best, bj = d, j
            if bj < 0:
                break
            matched[bj] = True
            total += (1 - k / n) * best
        return total / (n / 2)

    step = max(1, len(a) // 6)
    best = min(greedy(a, b, s) for s in range(0, len(a), step))
    best2 = min(greedy(b, a, s) for s in range(0, len(b), max(1, len(b) // 6)))
    return min(best, best2)


def glyph_distance(f, g, full=True):
    d = _seq_distance(f["seq"], g["seq"])
    d += 0.06 * abs(f["n"] - g["n"])
    d += 0.08 * abs(f["aspect"] - g["aspect"])
    if full:
        d = 0.55 * d + 0.45 * _cloud_distance(f["cloud"], g["cloud"])
    return d


BASE_PENALTY = 1.08  # 自分の手本と骨格フォントが同じくらい近いときは、手本を優先する
SMALL_KANA = set("ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ")


def script_of(ch):
    o = ord(ch)
    if ch.isdigit():
        return "digit"
    if ch.isascii():
        return "latin"
    if 0x3040 <= o <= 0x309F:
        return "hira"
    if 0x30A0 <= o <= 0x30FF:
        return "kata"
    if 0x4E00 <= o <= 0x9FFF:
        return "kanji"
    return "other"


def _size_adjust(cands, rel_h, heights=None):
    """字の高さを手がかりにする。

    - 小さい「っ」「ャ」などは、行の高さに比べて小さく書かれたときだけ候補にする
    - 「o」と「0」のように形が同じ字は、本来の高さ(骨格フォント)に近いほうを選ぶ
    """
    if rel_h is None:
        return cands
    out = []
    for ch, d in cands:
        if ch in SMALL_KANA:
            d += 0.06 if rel_h > 0.62 else -0.02
        elif heights and ch in heights:
            d += 0.05 * abs(math.log(max(rel_h, 0.05) / heights[ch]))
        out.append((ch, d))
    return sorted(out, key=lambda kv: kv[1])


def _context_rerank(chars):
    """前後の文字の種類(英字・かな・漢字)に合う候補を、僅差なら優先する。"""
    votes = {}
    for c in chars:
        if c["candidates"]:
            sc = script_of(c["candidates"][0][0])
            votes[sc] = votes.get(sc, 0) + 1
    if len(chars) < 2 or not votes:
        return chars
    main = max(votes, key=votes.get)
    if votes[main] < len(chars) / 2:
        return chars
    for c in chars:
        cands = c["candidates"]
        if not cands or script_of(cands[0][0]) == main:
            continue
        alt = next(((ch, d) for ch, d in cands if script_of(ch) == main), None)
        if alt and alt[1] - cands[0][1] < 0.08:
            c["char"] = alt[0]
            c["candidates"] = [list(alt)] + [x for x in cands if x[0] != alt[0]]
    return chars


def classify(strokes, templates, top=5, base=None):
    """1 文字分のストロークを分類し、候補 [(文字, 距離)] を返す。

    base: 骨格フォントの索引(engine.BaseIndex)。学習していない文字も候補にする。
    """
    if (not templates and base is None) or not strokes:
        return []
    f = glyph_features(strokes)
    rough = [(glyph_distance(f, g, full=False), ch, g, 1.0) for ch, g in templates]
    if base is not None:
        learned = {ch for ch, _ in templates}
        rough += [(d * BASE_PENALTY, ch, g, BASE_PENALTY) for d, ch, g in base.candidates(f, 10) if ch not in learned]
    rough.sort(key=lambda r: r[0])
    best: dict[str, float] = {}
    for _, ch, g, k in rough[: max(10, top * 2)]:
        d = glyph_distance(f, g, full=True) * k
        if d < best.get(ch, 1e9):
            best[ch] = d
    return sorted(best.items(), key=lambda kv: kv[1])[:top]


def _group_lines(strokes):
    """ストロークを縦方向の重なりで行に分ける。"""
    sizes = sorted(max(b[2] - b[0], b[3] - b[1]) for b in (bbox([s]) for s in strokes))
    tol = 0.25 * sizes[len(sizes) // 2] if sizes else 0.0
    lines = []
    for s in sorted(strokes, key=lambda s: bbox([s])[1]):
        _, sy0, _, sy1 = bbox([s])
        hit = [ln for ln in lines if sy0 <= ln["y1"] + tol and sy1 >= ln["y0"] - tol]
        if not hit:
            lines.append({"strokes": [s], "y0": sy0, "y1": sy1})
            continue
        # 複数の行にまたがるストロークは、それらの行を 1 行にまとめる
        main = hit[0]
        for ln in hit[1:]:
            main["strokes"].extend(ln["strokes"])
            main["y0"], main["y1"] = min(main["y0"], ln["y0"]), max(main["y1"], ln["y1"])
            lines.remove(ln)
        main["strokes"].append(s)
        main["y0"], main["y1"] = min(main["y0"], sy0), max(main["y1"], sy1)
    lines.sort(key=lambda ln: ln["y0"])
    return [ln["strokes"] for ln in lines]


def _group_columns(strokes):
    """1 行のストロークを横方向の重なりでかたまり(文字の候補)に分ける。"""
    items = sorted(strokes, key=lambda s: bbox([s])[0])
    _, y0, _, y1 = bbox(strokes)
    tol = 0.04 * max(y1 - y0, 1e-6)
    groups = []
    for s in items:
        sx0, _, sx1, _ = bbox([s])
        if groups and sx0 <= groups[-1]["x1"] + tol:
            groups[-1]["strokes"].append(s)
            groups[-1]["x1"] = max(groups[-1]["x1"], sx1)
        else:
            groups.append({"strokes": [s], "x0": sx0, "x1": sx1})
    return groups


def _recognize_line(strokes, templates, base=None, order=None):
    groups = _group_columns(strokes)
    if not groups:
        return "", []
    _, ly0, _, ly1 = bbox(strokes)
    line_h = max(ly1 - ly0, 1e-6)
    n = len(groups)
    max_span = 3
    cache = {}

    def span(i, j):
        if (i, j) not in cache:
            ss = [s for g in groups[i:j] for s in g["strokes"]]
            if order:
                ss.sort(key=lambda s: order.get(id(s), 0))  # 書いた順(筆順)に戻す
            w = groups[j - 1]["x1"] - groups[i]["x0"]
            cands = classify(ss, templates, base=base)
            _, sy0, _, sy1 = bbox(ss)
            cands = _size_adjust(cands, (sy1 - sy0) / line_h, getattr(base, "heights", None))
            # 何個のかたまりをまとめたかで重み付けする(無理に 1 文字へまとめない)
            cost = (cands[0][1] if cands else 1.0) * (j - i)
            # 行の高さより極端に横長になる結合は 1 文字としては不自然
            if j - i > 1 and w > 1.3 * line_h:
                cost += 1.0
            cache[(i, j)] = (cost + 0.12, cands)
        return cache[(i, j)]

    # 動的計画法で「どのかたまりを 1 文字にまとめるか」を決める
    best = [0.0] + [1e18] * n
    back = [0] * (n + 1)
    for j in range(1, n + 1):
        for i in range(max(0, j - max_span), j):
            c = best[i] + span(i, j)[0]
            if c < best[j]:
                best[j], back[j] = c, i
    parts = []
    j = n
    while j > 0:
        i = back[j]
        parts.append((i, j))
        j = i
    parts.reverse()

    gaps = [groups[parts[k][0]]["x0"] - groups[parts[k - 1][1] - 1]["x1"] for k in range(1, len(parts))]
    med_gap = sorted(gaps)[len(gaps) // 2] if gaps else 0.0
    chars, spaces = [], []
    prev_x1 = None
    for i, j in parts:
        cands = span(i, j)[1]
        gx0 = groups[i]["x0"]
        # 文字間のすき間が、ふだんのすき間より明らかに広ければ空白とみなす
        spaces.append(prev_x1 is not None and gx0 - prev_x1 > max(0.35 * line_h, 2.2 * max(med_gap, 0.0)))
        prev_x1 = groups[j - 1]["x1"]
        chars.append({"char": cands[0][0] if cands else "?", "candidates": [[c, round(d, 3)] for c, d in cands]})
    _context_rerank(chars)
    # 空白は英数字どうしの間だけ(日本語の文には空白を入れない)
    text = ""
    for k, (sp, c) in enumerate(zip(spaces, chars)):
        if sp and k and c["char"].isascii() and chars[k - 1]["char"].isascii():
            text += " "
        text += c["char"]
    return text, chars


def recognize(strokes, store: SampleStore, grid=None, base=None):
    """手書きのストロークをテキストに変換する。

    grid: {"x": 原点x, "y": 原点y, "size": マスの大きさ} を渡すとマス目単位で切り分ける。
    """
    strokes = clean_strokes(strokes)
    templates = store.templates()
    if not strokes:
        return {"text": "", "chars": []}
    if not templates and base is None:
        return {"text": "", "chars": [], "error": "まだ文字を学習していません。「学習」から文字を登録してください。"}

    if grid and float(grid.get("size", 0)) > 4:
        gx, gy, gs = float(grid.get("x", 0)), float(grid.get("y", 0)), float(grid["size"])
        cells: dict[tuple[int, int], list] = {}
        for s in strokes:
            x0, y0, x1, y1 = bbox([s])
            key = (math.floor(((y0 + y1) / 2 - gy) / gs), math.floor(((x0 + x1) / 2 - gx) / gs))
            cells.setdefault(key, []).append(s)
        rows: dict[int, dict[int, list]] = {}
        for (r, c), ss in cells.items():
            rows.setdefault(r, {})[c] = ss
        lines, chars = [], []
        for r in sorted(rows):
            cols = rows[r]
            line = ""
            for c in range(min(cols), max(cols) + 1):
                if c not in cols:
                    line += "　"
                    continue
                cands = classify(cols[c], templates, base=base)
                ch = cands[0][0] if cands else "?"
                line += ch
                chars.append({"char": ch, "candidates": [[a, round(d, 3)] for a, d in cands]})
            lines.append(line)
        return {"text": "\n".join(lines), "chars": chars}

    order = {id(s): i for i, s in enumerate(strokes)}
    lines, chars = [], []
    for line_strokes in _group_lines(strokes):
        t, c = _recognize_line(line_strokes, templates, base, order)
        lines.append(t)
        chars.extend(c)
    return {"text": "\n".join(lines), "chars": chars}
