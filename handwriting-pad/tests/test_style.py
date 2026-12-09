"""少ない手本からの書き癖の推定(骨格フォント KanjiVG が必要。なければ飛ばす)"""

import math
import os
import random
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

try:
    import numpy as np

    import strokefont
    import style
    from engine import Engine
    from handwriting import SampleStore, bbox

    HAVE = strokefont.find_kanjivg_dir() is not None
except ImportError:  # pragma: no cover
    HAVE = False

MINIMAL = "永東書力心あのるさアンツ257agR"
TRUE = dict(sx=0.82, sy=0.92, rot=math.radians(-5), shear=-0.2, dx=0.02, dy=0.06)


def fake_writer(font, store, chars, reps=2, seed=0):
    """骨格に決まった癖(傾き・平体・位置ずれ・揺れ)をかけた「手本」を登録する。"""
    rng = random.Random(seed)
    L = style._compose(TRUE["sx"], TRUE["sy"], TRUE["rot"], TRUE["shear"])
    for ch in chars:
        base = font.get(ch)
        cb = style._center(base)
        for _ in range(reps):
            strokes, t = [], 0.0
            for s in style._dense(base):
                s = np.array(style.smooth_stroke(s, 2))
                pts = []
                for x, y in s:
                    q = (np.array([x, y]) - cb) @ L.T + cb + [TRUE["dx"], TRUE["dy"]]
                    pts.append([q[0] + rng.gauss(0, 0.004), q[1] + rng.gauss(0, 0.004), t, 0.7])
                    t += 7
                strokes.append(pts)
                t += 180
            store.add(ch, strokes)


@unittest.skipUnless(HAVE, "KanjiVG がありません(pip install kanjivg)")
class StyleTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.font_path = os.path.join(cls.tmp.name, "strokefont.json.gz")
        strokefont.build(out_path=cls.font_path)
        cls.store = SampleStore(os.path.join(cls.tmp.name, "samples.json"))
        cls.engine = Engine(cls.store, cls.font_path)
        cls.engine.font.ready.wait(120)
        cls.engine.base.ready.wait(120)
        fake_writer(cls.engine.font, cls.store, MINIMAL)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_font_coverage(self):
        self.assertGreater(len(self.engine.font), 6000)
        for ch in "あア漢字Ag5。":
            self.assertIn(ch, self.engine.font)
        # 小書きのかなは小さく、下寄りにしてある
        x0, y0, x1, y1 = bbox(self.engine.font.get("ょ"))
        self.assertLess(y1 - y0, 0.45)
        self.assertGreater(y1, 0.8)

    def test_recovers_habits(self):
        p = self.engine.style().styles["all"]["params"]
        for k, tol in (("sx", 0.04), ("sy", 0.04), ("rot", 0.02), ("shear", 0.04), ("dx", 0.02), ("dy", 0.02)):
            self.assertAlmostEqual(p[k], TRUE[k], delta=tol, msg=k)
        self.assertGreater(p["p_mean"], 0.6)

    def test_estimates_unlearned_characters(self):
        glyphs = self.engine.synthesize("天気です。Hi", 0.5, seed=1)
        self.assertEqual("".join(g["char"] for g in glyphs), "天気です。Hi")
        self.assertTrue(all(g.get("estimated") for g in glyphs))
        self.assertFalse(any(g.get("fallback") for g in glyphs))
        learned = self.engine.synthesize("永", 0.5, seed=1)[0]
        self.assertNotIn("estimated", learned)
        # 推定した字にも、手本と同じ下寄りの位置ずれがある
        _, y0, _, y1 = bbox(glyphs[0]["strokes"])
        _, by0, _, by1 = bbox(self.engine.font.get("天"))
        self.assertGreater((y0 + y1) / 2, (by0 + by1) / 2 + 0.03)

    def test_recognizes_unlearned_words(self):
        ok = 0
        words = ["天気", "学校", "今日は", "電車の駅", "明日の時間", "ちょっと待って", "2026年12月"]
        for w in words:
            strokes, x = [], 0.0
            for g in self.engine.synthesize(w, 0.5, seed=11):
                strokes += [[[(x + p[0]) * 80, p[1] * 80, p[2], p[3]] for p in s] for s in g["strokes"]]
                x += g["advance"] * 1.08
            ok += self.engine.recognize(strokes)["text"] == w
        self.assertGreaterEqual(ok, len(words) - 1)

    def test_print_layout_uses_estimates(self):
        from printsheet.layout import layout

        res = layout("天気", self.engine, {"x": 0, "y": 0, "w": 200, "h": 80})
        self.assertEqual(res["estimated"], ["天", "気"])
        self.assertTrue(res["strokes"])


if __name__ == "__main__":
    unittest.main()
