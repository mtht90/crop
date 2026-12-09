"""手本・骨格フォント・書き癖をまとめて扱う。

- 学習した文字      : 自分の手本をそのまま使う(いちばん本人らしい)
- 学習していない文字: 骨格フォントに、手本から学んだ書き癖をかけて作る
- 文字認識          : 自分の手本 + 骨格フォント(約 6700 字)を候補にする
"""

from __future__ import annotations

import threading

import numpy as np

import handwriting
from handwriting import N_POINTS, SampleStore, glyph_features
from strokefont import DEFAULT_PATH, StrokeFont
from style import StyleModel


class BaseIndex:
    """骨格フォントの全文字の特徴量(認識の下調べを numpy で速くする)。"""

    def __init__(self, font: StrokeFont):
        self.font = font
        self.ready = threading.Event()
        self.chars: list[str] = []
        self.feats: list[dict] = []
        self.heights: dict[str, float] = {}

    def build(self):
        self.font.ready.wait()
        chars, feats = [], []
        for ch, g in self.font.glyphs.items():
            if not ch.strip():
                continue
            feats.append(glyph_features([[[x, y, 0, 0.5] for x, y in s] for s in g]))
            chars.append(ch)
        if chars:
            self.seq = np.array([f["seq"] for f in feats], np.float32)
            self.n = np.array([f["n"] for f in feats], np.float32)
            self.aspect = np.array([f["aspect"] for f in feats], np.float32)
            self.chars, self.feats = chars, feats
            # 本来の字の高さ(大文字・漢字の高さを 1 とした比)。「o」と「0」などの区別に使う
            ref = 0.72
            self.heights = {}
            for ch in chars:
                ys = [p[1] for s in self.font.glyphs[ch] for p in s]
                self.heights[ch] = max(0.15, (max(ys) - min(ys)) / ref)
        self.ready.set()

    def candidates(self, f, k=10):
        if not self.ready.is_set() or not self.chars:
            return []
        q = np.asarray(f["seq"], np.float32)
        d = np.linalg.norm(self.seq - q, axis=2).mean(axis=1)
        d += 0.06 * np.abs(self.n - f["n"]) + 0.08 * np.abs(self.aspect - f["aspect"])
        k = min(k, len(d))
        idx = np.argpartition(d, k - 1)[:k]
        return [(float(d[i]), self.chars[i], self.feats[i]) for i in idx]


class Engine:
    def __init__(self, store: SampleStore, font_path=DEFAULT_PATH, use_font=True):
        self.store = store
        self.font = StrokeFont(font_path)
        self.base = BaseIndex(self.font)
        self.model = StyleModel()
        self._fitted = None
        self.lock = threading.Lock()
        if use_font:
            def boot():
                self.font.load()
                self.base.build()
            threading.Thread(target=boot, daemon=True).start()
        else:
            self.font.error = "骨格フォントを使わない設定です"
            self.font.ready.set()
            self.base.ready.set()

    def style(self):
        key = (self.store.version, len(self.font))
        with self.lock:
            if self._fitted != key:
                self.model.fit(self.store, self.font)
                self._fitted = key
        return self.model

    def estimate(self, ch, variation, rng):
        base = self.font.get(ch)
        if not base:
            return None
        return self.style().apply(ch, base, variation, rng)

    def synthesize(self, text, variation=0.5, seed=None):
        return handwriting.synthesize(text, self.store, variation, seed, estimate=self.estimate)

    def recognize(self, strokes, grid=None):
        base = self.base if self.base.ready.is_set() and self.base.chars else None
        return handwriting.recognize(strokes, self.store, grid, base=base)

    def status(self):
        return {
            "font_chars": len(self.font),
            "font_loading": not self.font.ready.is_set(),
            "font_error": self.font.error,
            "style": self.style().summary() if self.font.ready.is_set() else {},
        }


__all__ = ["Engine", "BaseIndex", "N_POINTS"]
