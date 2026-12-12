# render_icon.py で撮った寿司を、のれんの紺の背景に載せて PWA 用のアイコンを書き出す
# 使い方: python3 scripts/make_icons.py <icon-raw.png>
import sys
from PIL import Image, ImageDraw, ImageFilter

raw = Image.open(sys.argv[1]).convert('RGBA')
raw = raw.crop(raw.getbbox())
OUT = 'public/icons'

def bg(n):
    im = Image.new('RGBA', (n, n))
    d = ImageDraw.Draw(im)
    top, bot = (46, 66, 128), (20, 30, 66)
    for y in range(n):
        t = y / (n - 1)
        d.line([(0, y), (n, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bot)) + (255,))
    # 真ん中をほんのり明るく
    glow = Image.new('L', (n, n), 0)
    ImageDraw.Draw(glow).ellipse([n * .12, n * .14, n * .88, n * .9], fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(n * .12))
    im = Image.composite(Image.new('RGBA', (n, n), (120, 150, 230, 255)), im, glow)
    return im

def icon(n, frac, name):
    im = bg(n)
    w = round(n * frac)
    s = raw.resize((w, round(raw.height * w / raw.width)), Image.LANCZOS)
    # 皿の影
    sh = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    a = s.split()[3].point(lambda v: v * 0.45)
    sh.paste((5, 10, 30, 255), (round((n - s.width) / 2), round((n - s.height) / 2 + n * .03)), a)
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(n * .02)))
    im.alpha_composite(s, (round((n - s.width) / 2), round((n - s.height) / 2)))
    im.convert('RGB').save(f'{OUT}/{name}', optimize=True)

import os
os.makedirs(OUT, exist_ok=True)
icon(512, .80, 'icon-512.png')
icon(192, .80, 'icon-192.png')
icon(512, .62, 'maskable-512.png')
icon(180, .74, 'apple-touch-icon.png')
