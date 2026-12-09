"""テスト用: MetaMoJi ClassRoom の画面に似せたプリント画像を作る。

    python3 tests/make_worksheet.py out.png

正解の記入欄(画面座標)を JSON で標準出力に出す。
"""

import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    "C:/Windows/Fonts/msgothic.ttc",
    "/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc",
]


def font(size):
    for f in FONT_CANDIDATES:
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def make(path):
    W, H = 1400, 1000
    im = Image.new("RGB", (W, H), (236, 236, 236))
    d = ImageDraw.Draw(im)
    # アプリのツールバー
    d.rectangle([0, 0, W, 56], fill=(250, 250, 250))
    for i in range(10):
        d.ellipse([20 + i * 50, 14, 48 + i * 50, 42], fill=(120, 140, 200))
    # 紙
    px, py = 150, 80
    d.rectangle([px + 4, py + 4, px + 1104, py + 904], fill=(200, 200, 200))
    d.rectangle([px, py, px + 1100, py + 900], fill="white")
    f, fb = font(22), font(30)
    d.text((px + 40, py + 30), "第3回 漢字と計算のプリント", font=fb, fill="black")
    truth = []

    # 名前欄(下線)
    d.text((px + 700, py + 40), "名前", font=f, fill="black")
    d.line([px + 760, py + 68, px + 1040, py + 68], fill="black", width=2)
    truth.append(("line", px + 762, py + 68 - 42, 276, 40))

    # 問1: 答えの枠 3 つ(1 つは記入済み)
    d.text((px + 40, py + 110), "問1 次の計算をしなさい。", font=f, fill="black")
    for i, q in enumerate(["12+7=", "35-8=", "6×4="]):
        x = px + 60 + i * 330
        d.text((x, py + 170), q, font=f, fill="black")
        d.rectangle([x + 90, py + 155, x + 240, py + 215], outline="black", width=2)
        truth.append(("box", x + 92, py + 157, 147, 57))
    d.text((px + 60 + 90 + 40, py + 170), "19", font=font(34), fill=(40, 40, 160))

    # 問2: 表(1 行目は見出し)
    d.text((px + 40, py + 250), "問2 表をうめなさい。", font=f, fill="black")
    tx, ty, cw, ch = px + 60, py + 290, 160, 56
    for r in range(4):
        for c in range(4):
            x0, y0 = tx + c * cw, ty + r * ch
            d.rectangle([x0, y0, x0 + cw, y0 + ch], outline=(30, 30, 30), width=2)
            if r == 0:
                d.text((x0 + 40, y0 + 15), ["品物", "個数", "値段", "合計"][c], font=f, fill="black")
            elif c == 0:
                d.text((x0 + 40, y0 + 15), ["りんご", "みかん", "なし"][r - 1], font=f, fill="black")
            else:
                truth.append(("box", x0 + 2, y0 + 2, cw - 3, ch - 3))

    # 問3: 下線の記入欄
    d.text((px + 40, py + 560), "問3 「はやい」を漢字で書きなさい。", font=f, fill="black")
    d.line([px + 460, py + 600, px + 700, py + 600], fill="black", width=2)
    truth.append(("line", px + 462, py + 560, 236, 38))

    # 問4: 縦書きの大きな枠(赤い枠線)
    d.text((px + 760, py + 250), "問4 感想", font=f, fill="black")
    d.rectangle([px + 800, py + 290, px + 900, py + 700], outline=(210, 40, 40), width=3)
    truth.append(("box", px + 803, py + 293, 95, 405))

    # 問5: 自由記述の大きな枠
    d.text((px + 40, py + 650), "問5 わかったことを書きなさい。", font=f, fill="black")
    d.rectangle([px + 60, py + 690, px + 740, py + 860], outline="black", width=2)
    truth.append(("box", px + 62, py + 692, 677, 167))

    im.save(path)
    return [dict(zip(("kind", "x", "y", "w", "h"), t)) for t in truth]


if __name__ == "__main__":
    print(json.dumps(make(sys.argv[1] if len(sys.argv) > 1 else "worksheet.png"), ensure_ascii=False))
