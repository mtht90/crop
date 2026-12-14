# Kenney Particle Pack(CC0)から、エフェクトに使う画像だけを選んで小さくする
# 黒い背景の版を使い、明るさをそのまま不透明度にした白い画像にする(色はゲームの中で付ける)
# 使い方: python3 scripts/make_fx.py <particle-pack の「PNG (Black background)」フォルダ>
import os, sys
from PIL import Image

src = sys.argv[1]
PICK = {
    'dot': 'circle_05',      # ぼんやりした光の粒
    'sparkle': 'star_07',    # きらっと光る十字
    'ring': 'circle_02',     # 広がる輪
    'smoke': 'smoke_04',     # 煙
    'heart': 'symbol_01',    # ハート
    'star': 'symbol_02',     # 星
    'glow': 'magic_05',      # 大きな光
    'streak': 'trace_06',    # 光の筋
}
os.makedirs('public/img/fx', exist_ok=True)
SOLID = {'heart', 'star'}  # 形のはっきりしたものは、透明の版から陰影を残して作る
for name, f in PICK.items():
    if name in SOLID:
        im = Image.open(os.path.join(src, '..', 'PNG (Transparent)', f + '.png')).convert('RGBA')
        x0, y0, x1, y1 = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
        side = max(x1 - x0, y1 - y0) * 1.1
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        im = im.crop((round(cx - side / 2), round(cy - side / 2), round(cx + side / 2), round(cy + side / 2))).resize((128, 128), Image.LANCZOS)
        lum = im.convert('L')
        hi = max(lum.getextrema()[1], 1)
        lum = lum.point(lambda v: min(255, round(80 + v * 175 / hi * 1.15)))
        out = Image.merge('LA', (lum, im.getchannel('A')))
    else:
        im = Image.open(os.path.join(src, f + '.png')).convert('L').resize((128, 128), Image.LANCZOS)
        out = Image.merge('LA', (Image.new('L', im.size, 255), im))
    out.save(f'public/img/fx/{name}.png', optimize=True)
    print(name, os.path.getsize(f'public/img/fx/{name}.png'))
