import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

try:
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None

from handwriting import bbox  # noqa: E402

HERE = os.path.dirname(__file__)


def iou(a, b):
    x0, y0 = max(a["x"], b["x"]), max(a["y"], b["y"])
    x1, y1 = min(a["x"] + a["w"], b["x"] + b["w"]), min(a["y"] + a["h"], b["y"] + b["h"])
    i = max(0, x1 - x0) * max(0, y1 - y0)
    return i / (a["w"] * a["h"] + b["w"] * b["h"] - i)


@unittest.skipIf(cv2 is None, "opencv がありません")
class PrintsheetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, HERE)
        import make_worksheet
        import seed_samples

        cls.tmp = tempfile.TemporaryDirectory()
        cls.img_path = os.path.join(cls.tmp.name, "ws.png")
        cls.truth = make_worksheet.make(cls.img_path)
        cls.store = seed_samples.seed(os.path.join(cls.tmp.name, "samples.json"), reps=2)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_detects_all_fields(self):
        from printsheet.detect import detect_regions

        regions = detect_regions(cv2.imread(self.img_path))
        for t in self.truth:
            best = max(regions, key=lambda r: iou(t, r))
            self.assertGreater(iou(t, best), 0.6, f"見つからない欄: {t}")
            self.assertEqual(best["kind"], t["kind"])
        # 記入済みの欄と見出しのマスは空欄扱いしない
        filled = [r for r in regions if not r["empty"]]
        self.assertGreaterEqual(len(filled), 8)
        tall = [r for r in regions if r["vertical"]]
        self.assertEqual(len(tall), 1)

    def test_layout_fits_inside(self):
        from printsheet.layout import layout

        for rect, text, vertical in [
            ({"x": 100, "y": 100, "w": 150, "h": 56}, "27", None),
            ({"x": 100, "y": 100, "w": 670, "h": 160}, "1234567890 9876543210 1357924680", None),
            ({"x": 100, "y": 100, "w": 95, "h": 400}, "十の口、ーの。", None),
        ]:
            res = layout(text, self.store, rect, vertical=vertical, seed=1)
            x0, y0, x1, y1 = bbox(res["strokes"])
            self.assertGreaterEqual(x0, rect["x"] - 3)
            self.assertGreaterEqual(y0, rect["y"] - 3)
            self.assertLessEqual(x1, rect["x"] + rect["w"] + 3)
            self.assertLessEqual(y1, rect["y"] + rect["h"] + 3)
        self.assertTrue(layout("十の", self.store, {"x": 0, "y": 0, "w": 90, "h": 400})["vertical"])

    def test_layout_errors(self):
        from printsheet.layout import LayoutError, layout

        with self.assertRaisesRegex(LayoutError, "学習していない"):
            layout("あ", self.store, {"x": 0, "y": 0, "w": 100, "h": 50})
        with self.assertRaises(LayoutError):
            layout("1234567890" * 20, self.store, {"x": 0, "y": 0, "w": 60, "h": 30})

    def test_simulated_write(self):
        from printsheet.controller import PrintController

        events = []
        ctrl = PrintController(self.store, lambda e, d: events.append(d), sim_image=self.img_path)
        cap = ctrl.capture()
        target = next(r for r in cap["regions"] if r["empty"] and r["kind"] == "box")
        plan = ctrl.preview(cap["capture_id"], [{"rect": target, "text": "42"}])
        self.assertTrue(plan["results"][0]["ok"])
        ctrl.write(plan["plan_id"], speed=50)
        ctrl.job.join(20)
        self.assertEqual(events[-1]["state"], "done", events[-1])
        again = ctrl.capture()
        same = max(again["regions"], key=lambda r: iou(target, r))
        self.assertFalse(same["empty"])

    def test_refuses_when_screen_changed(self):
        from printsheet.controller import PrintController

        events = []
        ctrl = PrintController(self.store, lambda e, d: events.append(d), sim_image=self.img_path)
        cap = ctrl.capture()
        target = next(r for r in cap["regions"] if r["empty"] and r["kind"] == "box")
        plan = ctrl.preview(cap["capture_id"], [{"rect": target, "text": "1"}])
        # 「スクロール」したことにする
        ctrl.screen.image = cv2.copyMakeBorder(ctrl.screen.image, 40, 0, 0, 0, cv2.BORDER_REPLICATE)[:-40]
        ctrl.write(plan["plan_id"], speed=50)
        ctrl.job.join(20)
        self.assertEqual(events[-1]["state"], "error")


if __name__ == "__main__":
    unittest.main()
