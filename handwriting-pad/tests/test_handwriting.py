import math
import os
import random
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from handwriting import SampleStore, recognize, resample, synthesize  # noqa: E402

# マス目 (0〜1) 上の簡単な字形。各ストロークは折れ線の頂点。
SHAPES = {
    "L": [[(0.3, 0.2), (0.3, 0.8), (0.7, 0.8)]],
    "T": [[(0.2, 0.2), (0.8, 0.2)], [(0.5, 0.2), (0.5, 0.8)]],
    "O": [[(0.5 + 0.3 * math.sin(a / 20 * 2 * math.pi), 0.5 - 0.3 * math.cos(a / 20 * 2 * math.pi)) for a in range(21)]],
    "X": [[(0.25, 0.2), (0.75, 0.8)], [(0.75, 0.2), (0.25, 0.8)]],
    "十": [[(0.15, 0.5), (0.85, 0.5)], [(0.5, 0.1), (0.5, 0.9)]],
}


def write(shape, rng, jitter=0.02, ox=0.0, oy=0.0, scale=1.0):
    strokes, t = [], 0.0
    for poly in SHAPES[shape]:
        pts = []
        dense = resample([[x, y, 0, 0.5] for x, y in poly], 25)
        for x, y, _, _ in dense:
            pts.append([ox + (x + rng.gauss(0, jitter)) * scale, oy + (y + rng.gauss(0, jitter)) * scale, t, 0.5])
            t += 12
        t += 150
        strokes.append(pts)
    return strokes


class EngineTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = SampleStore(os.path.join(self.tmp.name, "samples.json"))
        rng = random.Random(1)
        for ch in SHAPES:
            for _ in range(3):
                self.store.add(ch, write(ch, rng))

    def tearDown(self):
        self.tmp.cleanup()

    def test_persistence(self):
        again = SampleStore(self.store.path)
        self.assertEqual(again.summary(), {ch: 3 for ch in sorted(SHAPES)})
        self.assertTrue(again.delete("L", 0))
        self.assertEqual(again.summary()["L"], 2)

    def test_recognize_single(self):
        rng = random.Random(7)
        for ch in SHAPES:
            res = recognize(write(ch, rng, ox=100, oy=50, scale=80), self.store)
            self.assertEqual(res["text"], ch)

    def test_recognize_line_and_lines(self):
        rng = random.Random(3)
        strokes = []
        for i, ch in enumerate("LOT"):
            strokes += write(ch, rng, ox=40 + i * 85, oy=40, scale=80)
        for i, ch in enumerate("XL"):
            strokes += write(ch, rng, ox=40 + i * 85, oy=160, scale=80)
        self.assertEqual(recognize(strokes, self.store)["text"], "LOT\nXL")

    def test_word_space(self):
        rng = random.Random(11)
        strokes, x = [], 40
        for ch in "LO TX":
            if ch == " ":
                x += 60
                continue
            strokes += write(ch, rng, ox=x, oy=40, scale=80)
            x += 55
        self.assertEqual(recognize(strokes, self.store)["text"], "LO TX")

    def test_recognize_grid(self):
        rng = random.Random(5)
        strokes = write("T", rng, ox=10, oy=10, scale=80) + write("十", rng, ox=190, oy=10, scale=80)
        res = recognize(strokes, self.store, grid={"x": 10, "y": 10, "size": 90})
        self.assertEqual(res["text"], "T　十")

    def test_synthesize_varies_and_keeps_shape(self):
        a = synthesize("LT 十?", self.store, variation=0.6, seed=1)
        b = synthesize("LT 十?", self.store, variation=0.6, seed=2)
        self.assertEqual([g["char"] for g in a], ["L", "T", " ", "十", "?"])
        self.assertTrue(a[4]["fallback"])
        self.assertEqual(a[3]["advance"], 1.0)  # 全角はマス目どおり
        self.assertLess(a[0]["advance"], 1.0)   # 半角は詰める
        self.assertNotEqual(a[0]["strokes"], b[0]["strokes"])
        # 合成した字は、元の字として認識できる
        for g in a[:2] + a[3:4]:
            self.assertEqual(recognize(g["strokes"], self.store)["text"], g["char"])

    def test_empty_store_message(self):
        empty = SampleStore(os.path.join(self.tmp.name, "none.json"))
        res = recognize(write("L", random.Random(0)), empty)
        self.assertIn("error", res)


if __name__ == "__main__":
    unittest.main()
