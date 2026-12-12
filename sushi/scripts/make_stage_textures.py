# 寿司屋の舞台用テクスチャを作る(木目・しっくい・のれん・品書き・看板・ちょうちん・レーン・障子)
# 使い方: python3 scripts/make_stage_textures.py  → scripts/stage/tex/*.png|jpg
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'stage', 'tex')
FONT = os.path.join(HERE, 'stage', 'ZenAntique-subset.ttf')
os.makedirs(OUT, exist_ok=True)
random.seed(7)


def ensure_font():
    """このファイルに書いた文字だけを含む Zen Antique(TTF)を Google Fonts から取り直す。取れなければ手元のものを使う"""
    import re
    import urllib.parse
    import urllib.request
    chars = ''.join(sorted(set(c for c in open(__file__, encoding='utf-8').read() if ord(c) > 0x2000)))
    try:
        url = 'https://fonts.googleapis.com/css2?family=Zen+Antique&text=' + urllib.parse.quote(chars)
        css = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/4.0'})).read().decode()
        font_url = re.search(r'url\((https://fonts\.gstatic\.com[^)]*)\)', css).group(1)
        open(FONT, 'wb').write(urllib.request.urlopen(font_url).read())
    except Exception as e:  # ネットにつながらないときは、前に取ったものを使う
        print('font fetch skipped:', e)


ensure_font()


def font(size):
    return ImageFont.truetype(FONT, size)


def wood(name, base, dark, size=512, lines=70, wobble=6):
    im = Image.new('RGB', (size, size), base)
    d = ImageDraw.Draw(im)
    for _ in range(lines):
        y0 = random.uniform(0, size)
        amp = random.uniform(1, wobble)
        ph = random.uniform(0, 6.28)
        w = random.choice([1, 1, 2, 3])
        t = random.uniform(0.15, 0.55)
        col = tuple(int(base[i] * (1 - t) + dark[i] * t) for i in range(3))
        pts = []
        for x in range(0, size + 8, 8):
            # 横方向に繰り返してもつながるよう、周期を画像幅に合わせる
            y = y0 + amp * math.sin(ph + x / size * 2 * math.pi * random.choice([1, 1, 2]))
            pts.append((x, y))
        for dy in (-size, 0, size):
            d.line([(x, y + dy) for x, y in pts], fill=col, width=w)
    im = im.filter(ImageFilter.GaussianBlur(0.6))
    im.save(os.path.join(OUT, name), quality=88)


def plaster():
    size = 512
    im = Image.new('RGB', (size, size), (241, 231, 211))
    px = im.load()
    for y in range(size):
        for x in range(size):
            n = random.randint(-7, 7)
            r, g, b = px[x, y]
            px[x, y] = (r + n, g + n, b + n)
    im = im.filter(ImageFilter.GaussianBlur(1.2))
    im.save(os.path.join(OUT, 'plaster.jpg'), quality=85)


def floor():
    size = 512
    im = Image.new('RGB', (size, size), (120, 104, 90))
    d = ImageDraw.Draw(im)
    n = 4
    s = size // n
    for j in range(n):
        for i in range(n):
            v = random.randint(-10, 10)
            c = (168 + v, 152 + v, 134 + v)
            d.rectangle([i * s + 3, j * s + 3, (i + 1) * s - 3, (j + 1) * s - 3], fill=c)
    im = im.filter(ImageFilter.GaussianBlur(0.8))
    im.save(os.path.join(OUT, 'floor.jpg'), quality=85)


def noren():
    w, h = 768, 512
    im = Image.new('RGB', (w, h), (31, 47, 92))
    d = ImageDraw.Draw(im)
    # 上の縫い目
    d.rectangle([0, 0, w, 26], fill=(24, 36, 72))
    f = font(250)
    txt = '寿司'
    bb = d.textbbox((0, 0), txt, font=f)
    d.text(((w - (bb[2] - bb[0])) / 2 - bb[0], (h - (bb[3] - bb[1])) / 2 - bb[1] + 10), txt, font=f, fill=(247, 242, 230))
    im.save(os.path.join(OUT, 'noren.png'))


def sign():
    w, h = 1024, 256
    im = Image.open(os.path.join(OUT, 'wood_dark.jpg')).resize((w, w)).crop((0, 0, w, h))
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, w - 10, h - 10], outline=(200, 160, 80), width=8)
    f = font(170)
    txt = '回転寿司'
    bb = d.textbbox((0, 0), txt, font=f)
    d.text(((w - (bb[2] - bb[0])) / 2 - bb[0], (h - (bb[3] - bb[1])) / 2 - bb[1]), txt, font=f, fill=(250, 236, 200))
    im.save(os.path.join(OUT, 'sign.jpg'), quality=90)


def menu():
    # 木札(縦書きの品書き)を横に並べた帯
    names = ['まぐろ', 'とろ', 'サーモン', 'かっぱ巻', 'おしんこ', '手巻', '軍艦', '花ロール']
    tw, th = 128, 512
    w = tw * len(names)
    im = Image.new('RGB', (w, th), (70, 45, 28))
    base = Image.open(os.path.join(OUT, 'wood_light.jpg')).rotate(90)
    d = ImageDraw.Draw(im)
    f = font(78)
    fs = font(40)
    for i, n in enumerate(names):
        x0 = i * tw + 8
        tag = base.crop((i * 20, 0, i * 20 + tw - 16, th - 16))
        im.paste(tag, (x0, 8))
        y = 40
        for ch in n:
            if ch == 'ー':
                d.line([(x0 + 56, y + 12), (x0 + 56, y + 62)], fill=(30, 20, 12), width=8)
                y += 78
                continue
            bb = d.textbbox((0, 0), ch, font=f)
            d.text((x0 + 56 - (bb[2] + bb[0]) / 2, y - bb[1]), ch, font=f, fill=(30, 20, 12))
            y += min(78, bb[3] - bb[1] + 10) if ch in 'ゃゅょャュョ' else 78
        bb = d.textbbox((0, 0), '百円', font=fs)
        d.text((x0 + 56 - (bb[2] + bb[0]) / 2, th - 70), '百円', font=fs, fill=(170, 40, 30))
    im.save(os.path.join(OUT, 'menu.jpg'), quality=90)


def lantern():
    w, h = 512, 512
    im = Image.new('RGB', (w, h), (214, 52, 38))
    d = ImageDraw.Draw(im)
    for y in range(0, h, 24):
        d.line([(0, y), (w, y)], fill=(180, 38, 28), width=3)
    f = font(150)
    for i, ch in enumerate('寿司'):
        bb = d.textbbox((0, 0), ch, font=f)
        # 筒の前と後ろ、両方に字を入れる
        for cx in (w * 0.25, w * 0.75):
            d.text((cx - (bb[2] + bb[0]) / 2, 90 + i * 170 - bb[1]), ch, font=f, fill=(24, 14, 10))
    im.save(os.path.join(OUT, 'lantern.jpg'), quality=90)


def belt():
    # 回転寿司のレーン(三日月形の板がつながったもの)。縦方向に繰り返す
    w, h = 256, 256
    im = Image.new('RGB', (w, h), (214, 218, 222))
    d = ImageDraw.Draw(im)
    seg = h // 2
    for k in range(-1, 3):
        y = k * seg
        d.arc([-w * 0.35, y - seg * 0.5, w * 1.35, y + seg * 0.9], 200, 340, fill=(140, 146, 154), width=5)
        d.arc([-w * 0.35, y - seg * 0.5 + 6, w * 1.35, y + seg * 0.9 + 6], 200, 340, fill=(245, 247, 250), width=3)
    d.rectangle([0, 0, 10, h], fill=(120, 126, 134))
    d.rectangle([w - 10, 0, w, h], fill=(120, 126, 134))
    im = im.filter(ImageFilter.GaussianBlur(0.7))
    im.save(os.path.join(OUT, 'belt.png'))


def shoji():
    w, h = 256, 512
    im = Image.new('RGB', (w, h), (252, 246, 228))
    d = ImageDraw.Draw(im)
    for x in range(0, w + 1, w // 3):
        d.rectangle([x - 5, 0, x + 5, h], fill=(150, 110, 70))
    for y in range(0, h + 1, h // 6):
        d.rectangle([0, y - 5, w, y + 5], fill=(150, 110, 70))
    im.save(os.path.join(OUT, 'shoji.png'))


def tags():
    # 横の壁に並ぶ品書きの木札(色ちがいも混ぜる)
    items = [
        ('大トロ', '五百円', 'white'), ('中トロ', '三百円', 'white'), ('本日のおすすめ', '', 'red'), ('えび', '百円', 'white'),
        ('いか', '百円', 'white'), ('うに', '五百円', 'black'), ('いくら', '三百円', 'white'), ('あなご', '二百円', 'white'),
        ('旬', '', 'red'), ('玉子', '百円', 'white'), ('ほたて', '二百円', 'white'), ('はまち', '百円', 'white'),
        ('鯛', '二百円', 'black'), ('あじ', '百円', 'white'), ('茶碗蒸し', '二百円', 'white'), ('味噌汁', '百円', 'white'),
    ]
    tw, th = 128, 640
    im = Image.new('RGB', (tw * len(items), th), (60, 38, 24))
    base = Image.open(os.path.join(OUT, 'wood_light.jpg')).rotate(90).resize((512, 1024))
    d = ImageDraw.Draw(im)
    for i, (name, price, kind) in enumerate(items):
        x0 = i * tw + 7
        if kind == 'white':
            im.paste(base.crop((i * 23, 0, i * 23 + tw - 14, th - 14)), (x0, 7))
            ink, sub = (28, 18, 10), (170, 40, 30)
        else:
            bg = (178, 40, 30) if kind == 'red' else (32, 26, 22)
            d.rectangle([x0, 7, x0 + tw - 15, th - 8], fill=bg)
            d.rectangle([x0 + 6, 13, x0 + tw - 21, th - 14], outline=(230, 190, 110), width=3)
            ink, sub = (250, 238, 210), (240, 200, 120)
        n = len(name)
        size = 80 if n <= 4 else int(80 * 4.6 / n)
        f = font(size)
        cx = x0 + (tw - 14) / 2
        y = 34
        for ch in name:
            bb = d.textbbox((0, 0), ch, font=f)
            d.text((cx - (bb[2] + bb[0]) / 2, y - bb[1]), ch, font=f, fill=ink)
            y += size + 2
        if price:
            fs = font(34)
            yy = th - 40 - 36 * len(price)
            for ch in price:
                bb = d.textbbox((0, 0), ch, font=fs)
                d.text((cx - (bb[2] + bb[0]) / 2, yy - bb[1]), ch, font=fs, fill=sub)
                yy += 36
    im.save(os.path.join(OUT, 'tags.jpg'), quality=90)


def tablet():
    # 注文用タッチパネルの画面(寿司の写真がならぶ感じ)
    w, h = 256, 176
    im = Image.new('RGB', (w, h), (250, 246, 236))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, w, 26], fill=(200, 54, 42))
    d.text((10, 3), '注文', font=font(20), fill=(255, 255, 255))
    cols = [(232, 80, 70), (244, 150, 90), (60, 70, 50), (240, 200, 90), (230, 110, 130), (90, 150, 90)]
    for r in range(2):
        for c in range(3):
            x, y = 12 + c * 80, 36 + r * 68
            d.rounded_rectangle([x, y, x + 72, y + 60], 8, fill=(255, 255, 255), outline=(220, 210, 195), width=2)
            d.ellipse([x + 12, y + 12, x + 60, y + 44], fill=(245, 236, 220))
            d.rounded_rectangle([x + 16, y + 14, x + 56, y + 30], 6, fill=cols[(r * 3 + c) % len(cols)])
    im.save(os.path.join(OUT, 'tablet.png'))


def ceiling_light():
    # 天井の明かり(和紙ごしの光)
    w = 256
    im = Image.new('RGB', (w, w), (255, 236, 196))
    d = ImageDraw.Draw(im)
    for i in range(1, 4):
        d.line([(i * w // 4, 0), (i * w // 4, w)], fill=(150, 104, 62), width=6)
        d.line([(0, i * w // 4), (w, i * w // 4)], fill=(150, 104, 62), width=6)
    im = im.filter(ImageFilter.GaussianBlur(1.2))
    im.save(os.path.join(OUT, 'ceiling_light.jpg'), quality=90)


wood('wood_mid.jpg', (128, 86, 54), (88, 56, 34))
wood('wood_light.jpg', (233, 200, 152), (190, 140, 88))
wood('wood_dark.jpg', (96, 60, 36), (52, 30, 18))
wood('wood_red.jpg', (150, 52, 36), (100, 30, 20), lines=40, wobble=3)
plaster()
floor()
noren()
sign()
menu()
lantern()
belt()
shoji()
tags()
tablet()
ceiling_light()
print('ok', sorted(os.listdir(OUT)))
