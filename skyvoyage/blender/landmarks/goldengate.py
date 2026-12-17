"""ゴールデンゲートブリッジ(アメリカ・サンフランシスコ)— 夕日と、海から流れ込む霧

中央の径間 1280m、塔の高さは海面から 227m、橋桁は海面から 67m、幅 27m。
主ケーブルは直径 0.92m、塔の頂上から放物線を描いて垂れ、15.2m おきに吊りケーブルが橋桁を吊る。
色は「インターナショナル・オレンジ」。橋は南北(Y 軸)に、塔は y=±640。
"""

import math
import random

from mathutils import Matrix, Vector

import lib
from lib import Builder, hexcol, jitter, scale, fbm, ridged

ORANGE = hexcol('#b9402e')
ORANGE_D = hexcol('#8c3022')
CONCRETE = hexcol('#a9a49a')
TOWER_Y = 640.0
SIDE = 343.0
ANCHOR_Y = TOWER_Y + SIDE
DECK = 67.0
TOP = 227.0
CABLE_TOP = 219.0
CX = 14.0  # ケーブル・トラスの位置(橋の中心から)


def deck_z(y):
    if abs(y) < TOWER_Y:
        return DECK + 3.0 * (1 - (y / TOWER_Y) ** 2)
    return DECK - (abs(y) - TOWER_Y) * 0.012


def cable_z(y):
    a = abs(y)
    if a <= TOWER_Y:
        return deck_z(0) + 3.0 + (CABLE_TOP - deck_z(0) - 3.0) * (a / TOWER_Y) ** 2
    t = min(1.0, (a - TOWER_Y) / SIDE)
    return CABLE_TOP + (deck_z(ANCHOR_Y) + 4 - CABLE_TOP) * t - 28 * math.sin(math.pi * t)


def build_bridge(rng):
    b = Builder('goldengate', ao=True, ao_dist=20)
    # ---- 塔
    for ty in (-TOWER_Y, TOWER_Y):
        # 海の中の橋脚
        b.lathe([(30, -8), (30, 12), (28, 13)], (0, ty, 0), seg=32, mat='stone', col=CONCRETE, sx=1.25, sy=0.75)
        b.aabox(-24, ty - 14, 13, 24, ty + 14, 16, 'stone', CONCRETE)
        # 脚:段々に細くなる
        secs = [(16, 9.6, 5.2), (75, 8.6, 4.8), (130, 7.6, 4.4), (170, 6.6, 3.9), (205, 5.6, 3.5), (TOP, 5.0, 3.2)]
        for sx in (-1, 1):
            x0 = sx * 19.5
            for k in range(len(secs) - 1):
                z0, hy, hx = secs[k]
                z1 = secs[k + 1][0]
                b.aabox(x0 - hx, ty - hy, z0, x0 + hx, ty + hy, z1, 'paint', jitter(ORANGE, 0.02, rng))
                # 縦の溝(アール・デコの陰影)
                for u in (-0.55, 0.0, 0.55):
                    for sy in (-1, 1):
                        b.aabox(x0 + u * hx - 0.35, ty + sy * hy - 0.05, z0 + 1.5, x0 + u * hx + 0.35, ty + sy * hy + 0.05 * sy,
                                z1 - 1.5, 'paint', ORANGE_D)
            # 頂上の飾り
            b.aabox(x0 - 5.4, ty - 5.6, TOP, x0 + 5.4, ty + 5.6, TOP + 1.2, 'paint', ORANGE_D)
            # 航空障害灯
            b.cyl((x0, ty, TOP + 1.2), (x0, ty, TOP + 2.4), 0.5, seg=8, mat='glow_lamp', col=hexcol('#ff5040'))
        # 橋桁より上の門形の梁(4 段)。正面に縦長の飾りパネル
        for (zc, hh) in ((100, 11), (140, 9), (178, 8), (214, 9)):
            b.aabox(-15, ty - 4.5, zc - hh / 2, 15, ty + 4.5, zc + hh / 2, 'paint', ORANGE)
            for sy in (-1, 1):
                for u in range(-5, 6):
                    b.aabox(u * 2.4 - 0.6, ty + sy * 4.5 - 0.06, zc - hh / 2 + 1.2, u * 2.4 + 0.6, ty + sy * 4.6, zc + hh / 2 - 1.2,
                            'paint', ORANGE_D)
        # 橋桁より下の X 形の筋交い
        for (za, zb) in ((18, 40), (40, 60)):
            for sy in (-1, 1):
                b.beam((-14, ty + sy * 3, za), (14, ty + sy * 3, zb), 1.6, 1.6, 'paint', ORANGE)
                b.beam((14, ty + sy * 3, za), (-14, ty + sy * 3, zb), 1.6, 1.6, 'paint', ORANGE)
            b.aabox(-15, ty - 4, zb - 1.5, 15, ty + 4, zb + 1.5, 'paint', ORANGE)
    # ---- 橋桁(道路+補剛トラス)
    y0, y1 = -ANCHOR_Y - 330, ANCHOR_Y + 260
    step = 7.6
    y = y0
    prev = None
    while y < y1:
        ya, yb = y, min(y1, y + step)
        za, zb = deck_z(ya), deck_z(yb)
        # 道路面
        b.poly([(-13.5, ya, za), (13.5, ya, za), (13.5, yb, zb), (-13.5, yb, zb)], 'stone', hexcol('#3b3a3a'))
        b.poly([(-13.6, yb, zb - 0.8), (13.6, yb, zb - 0.8), (13.6, ya, za - 0.8), (-13.6, ya, za - 0.8)], 'paint', ORANGE_D)
        # 歩道と手すり
        for sx in (-1, 1):
            b.poly([(sx * 12.5, ya, za + 0.25), (sx * 13.6, ya, za + 0.25), (sx * 13.6, yb, zb + 0.25), (sx * 12.5, yb, zb + 0.25)][::(1 if sx > 0 else -1)],
                   'stone', hexcol('#8f8a82'))
            b.beam((sx * 13.6, ya, za + 1.3), (sx * 13.6, yb, zb + 1.3), 0.15, 0.25, 'paint', ORANGE)
            b.beam((sx * 13.6, ya, za + 0.25), (sx * 13.6, ya, za + 1.3), 0.12, 0.12, 'paint', ORANGE)
            # トラス(上弦・下弦・斜材・垂直材)
            d = 7.6
            b.beam((sx * CX, ya, za - 0.8), (sx * CX, yb, zb - 0.8), 0.9, 0.9, 'paint', ORANGE)
            b.beam((sx * CX, ya, za - d), (sx * CX, yb, zb - d), 0.9, 0.9, 'paint', ORANGE)
            b.beam((sx * CX, ya, za - 0.8), (sx * CX, ya, za - d), 0.6, 0.6, 'paint', ORANGE)
            if int((y - y0) / step) % 2 == 0:
                b.beam((sx * CX, ya, za - d), (sx * CX, yb, zb - 0.8), 0.5, 0.5, 'paint', ORANGE)
            else:
                b.beam((sx * CX, ya, za - 0.8), (sx * CX, yb, zb - d), 0.5, 0.5, 'paint', ORANGE)
        # 下の横つなぎ
        b.beam((-CX, ya, za - 7.6), (CX, ya, za - 7.6), 0.5, 0.5, 'paint', ORANGE_D)
        y = yb
    # 車線の白線
    for lx in (-7.5, -4.5, -1.5, 1.5, 4.5, 7.5):
        yy = y0
        while yy < y1:
            z = deck_z(yy)
            b.poly([(lx - 0.08, yy, z + 0.03), (lx + 0.08, yy, z + 0.03), (lx + 0.08, yy + 3, deck_z(yy + 3) + 0.03),
                    (lx - 0.08, yy + 3, deck_z(yy + 3) + 0.03)], 'paint', hexcol('#e8e4d8'))
            yy += 12
    # 街灯(ナトリウム灯)
    yy = y0 + 10
    while yy < y1:
        for sx in (-1, 1):
            z = deck_z(yy)
            b.beam((sx * 13.3, yy, z), (sx * 13.3, yy, z + 8), 0.2, 0.2, 'paint', ORANGE_D)
            b.beam((sx * 13.3, yy, z + 8), (sx * 12.0, yy, z + 8.3), 0.15, 0.15, 'paint', ORANGE_D)
            b.aabox(sx * 12.0 - 0.3, yy - 0.3, z + 7.9, sx * 12.0 + 0.3, yy + 0.3, z + 8.2, 'glow_lamp', hexcol('#ffd29a'))
        yy += 50
    # ---- 主ケーブルと吊りケーブル
    cab = Builder('cables', ao=False)
    ys = []
    yy = -ANCHOR_Y
    while yy <= ANCHOR_Y + 0.1:
        ys.append(yy)
        yy += 7.6
    for sx in (-1, 1):
        x = sx * CX
        for k in range(len(ys) - 1):
            cab.cyl((x, ys[k], cable_z(ys[k])), (x, ys[k + 1], cable_z(ys[k + 1])), 0.46, seg=8, mat='paint',
                    col=ORANGE, caps=False)
        # 吊りケーブル(15.2m おき、2 本ずつ)
        for k in range(0, len(ys), 2):
            yk = ys[k]
            if abs(abs(yk) - TOWER_Y) < 8:
                continue
            for dx in (-0.35, 0.35):
                cab.beam((x + dx, yk, deck_z(yk)), (x + dx, yk, cable_z(yk) - 0.3), 0.09, 0.09, 'paint', ORANGE_D)
            # ケーブルバンド
            cab.cyl((x, yk - 0.8, cable_z(yk - 0.8)), (x, yk + 0.8, cable_z(yk + 0.8)), 0.58, seg=8, mat='paint', col=ORANGE_D)
    # 塔の上のサドル
    for ty in (-TOWER_Y, TOWER_Y):
        for sx in (-1, 1):
            b.aabox(sx * CX - 1.6, ty - 5, CABLE_TOP - 1, sx * CX + 1.6, ty + 5, CABLE_TOP + 1.8, 'paint', ORANGE_D)
    # ---- アンカー(ケーブルを留める巨大なコンクリート)と南のアーチ
    for sgn in (-1, 1):
        ay = sgn * ANCHOR_Y
        b.aabox(-30, ay - 40, -6, 30, ay + 40, deck_z(ay) + 6, 'stone', CONCRETE)
        b.aabox(-26, ay - 36, deck_z(ay) + 6, 26, ay + 36, deck_z(ay) + 9, 'stone', scale(CONCRETE, 0.9))
    # フォートポイントのアーチ(南のアンカーのさらに南)
    fy = -ANCHOR_Y - 160
    for sx in (-1, 1):
        prev = None
        for k in range(25):
            t = k / 24
            yy = fy - 110 + 220 * t
            z = 10 + 50 * math.sin(math.pi * t)
            p = (sx * CX, yy, z)
            if prev:
                b.beam(prev, p, 2.0, 2.0, 'paint', ORANGE)
                b.beam(p, (sx * CX, yy, deck_z(yy) - 1), 0.5, 0.5, 'paint', ORANGE)
            prev = p
    # 北の高架の橋脚
    for yy in range(int(ANCHOR_Y + 40), int(ANCHOR_Y + 260), 40):
        g = H(0, yy)
        if g < deck_z(yy) - 8:
            for sx in (-1, 1):
                b.aabox(sx * 11 - 2, yy - 2, g - 3, sx * 11 + 2, yy + 2, deck_z(yy) - 7.6, 'paint', ORANGE)
    return b, cab


def H(x, y):
    """海(0 より下)と、北のマリン岬の急な丘、南のプレシディオの丘とサンフランシスコの街"""
    z = -30.0
    # 北:マリン岬
    if y > 900:
        k = (y - 900) / 220
        hills = 240 * ridged(x / 1400, y / 1400, 5, seed=2) + 60
        z = max(z, min(hills, -10 + k * 120) + 15 * fbm(x / 120, y / 120, 2))
    # 南:海岸からゆるやかに上がる丘(サンフランシスコ)
    if y < -1150:
        k = (-1150 - y) / 150
        city = 30 + 60 * (0.5 + 0.5 * fbm(x / 1600, y / 1600, 3, seed=6)) + max(0, -y - 3000) * 0.0
        # ソーサリートやエンジェル島などは省略
        z = max(z, min(city, -8 + k * 25))
    # 東の湾の中のアルカトラズ島
    d = math.hypot((x - 4600) / 260, (y + 2600) / 130)
    if d < 1.2:
        z = max(z, 40 * (1 - d / 1.2) ** 0.5 - 3)
    return z


def build_land(rng):
    def col(x, y, z, s):
        if z < 2:
            return jitter(hexcol('#6f6a5f'), 0.05)
        if y > 900:
            # マリン岬:枯れ草色と、谷筋の緑の茂み
            g = 0.5 + 0.5 * fbm(x / 160, y / 160, 3, seed=1)
            c = lib.mix(hexcol('#b39760'), hexcol('#5b6638'), g * g)
            if s > 0.9:
                c = lib.mix(c, hexcol('#7a6a5a'), 0.5)
            return jitter(c, 0.06)
        # プレシディオの森と街
        if -2600 < y < -1150 and x < 1500:
            return jitter(lib.mix(hexcol('#3e5531'), hexcol('#55683c'), 0.5 + 0.5 * fbm(x / 100, y / 100, 2)), 0.08)
        return jitter(hexcol('#8d8579'), 0.05)

    near = lib.terrain('gg_land', -4000, -4500, 6000, 4500, 250, 225, H, col, skirt=40)

    def hfar(x, y):
        if -3990 < x < 5990 and -4490 < y < 4490:
            return H(x, y) - 10
        return H(x, y) if (y > 900 or y < -1150) else -40

    far = lib.terrain('gg_far', -30000, -30000, 30000, 30000, 120, 120, hfar, col, skirt=100)
    # サンフランシスコの街並み(白っぽいビルが坂に並ぶ)と、ダウンタウンの高層ビル
    city = Builder('sf', ao=False)
    walls = ['#e6e1d8', '#d9d2c5', '#efe9df', '#cfc6b8', '#e3d9c8', '#bdb5a9', '#f2efe8']
    for gy in range(-6500, -1300, 70):
        for gx in range(-2500, 9000, 70):
            if gx < 1500 and gy > -2600:
                continue  # プレシディオ
            x0 = gx + 6
            y0 = gy + 6
            z = H(x0 + 30, y0 + 30)
            if z < 5:
                continue
            for k in range(rng.randint(4, 8)):
                x = x0 + rng.random() * 50
                y = y0 + rng.random() * 50
                w = 8 + rng.random() * 8
                d = 12 + rng.random() * 10
                down = math.hypot(gx - 7000, gy + 3200)
                h = 8 + rng.random() * 8 + (max(0, 1400 - down) / 1400) ** 2 * (60 + rng.random() * 140)
                h = lib.floors_h(h)
                wc = jitter(hexcol(rng.choice(walls)), 0.05, rng)
                if math.hypot(x - 1200, y + 1500) < 2600 or h > 60:
                    lib.facade_box(city, x, y, z - 6, x + w, y + d, z + h, wc, base=z)
                else:
                    # 遠くは窓を描かず、窓の分だけ少し暗い色の箱に
                    city.aabox(x, y, z - 6, x + w, y + d, z + h, 'plaster', scale(wc, 0.82))
    # トランスアメリカ・ピラミッド
    px, py = 7050, -3350
    z = H(px, py)
    city.prism([(-26, -26), (26, -26), (26, 26), (-26, 26)], z, z + 8, 'stone', hexcol('#e9e6e0'))
    sk = Builder('sf_towers', ao=False)
    sk.poly([(px - 26, py - 26, z + 8), (px + 26, py - 26, z + 8), (px, py, z + 260)], 'stone', hexcol('#ecebe6'))
    sk.poly([(px + 26, py - 26, z + 8), (px + 26, py + 26, z + 8), (px, py, z + 260)], 'stone', hexcol('#e4e2dc'))
    sk.poly([(px + 26, py + 26, z + 8), (px - 26, py + 26, z + 8), (px, py, z + 260)], 'stone', hexcol('#ecebe6'))
    sk.poly([(px - 26, py + 26, z + 8), (px - 26, py - 26, z + 8), (px, py, z + 260)], 'stone', hexcol('#e4e2dc'))
    # セールスフォース・タワー(角の丸い細長い塔)
    sx, sy = 7600, -4300
    z = H(sx, sy)
    sk.lathe([(30, 0), (30, 300), (24, 320), (12, 326)], (sx, sy, z), seg=16, mat='glass', col=hexcol('#b8c0c8'), sx=1.0, sy=0.7)
    # コイトタワー
    sk.cyl((6200, -2700, H(6200, -2700)), (6200, -2700, H(6200, -2700) + 64), 5, 4.6, seg=12, mat='stone', col=hexcol('#efe9dc'))
    # アルカトラズの監獄
    sk.aabox(4560, -2620, 25, 4700, -2580, 42, 'stone', hexcol('#d9d2c2'))
    sk.cyl((4520, -2600, 30), (4520, -2600, 62), 2.5, 1.6, seg=8, mat='stone', col=hexcol('#e6e1d4'))
    # 木(プレシディオのユーカリと糸杉)
    for i in range(9000):
        x = -3800 + rng.random() * 5300
        y = -2600 + rng.random() * 1450
        z = H(x, y)
        if z < 4:
            continue
        lib.add_tree('conifer' if rng.random() < 0.6 else 'round', x, y, z, 16 + rng.random() * 12,
                     jitter(hexcol('#33492c'), 0.15, rng))
    for i in range(3000):
        x = -3800 + rng.random() * 9600
        y = 1000 + rng.random() * 3400
        z = H(x, y)
        if z < 4 or rng.random() < 0.6:
            continue
        lib.add_tree('round', x, y, z, 4 + rng.random() * 4, jitter(hexcol('#4f5f34'), 0.15, rng))
    return [near, far, city, sk]


def build():
    rng = random.Random(1937)
    random.seed(1937)
    # サンフランシスコ:横長の連窓(ビル)、1 階は店
    lib.FACADE.update(gf=4.5, fl=3.6, bay=3.0, sill=0.95, ww=1.4, wh=2.2, shut=0, balc=0, shop=1,
                      lit=0.5, ribbon=1, pediment=0)
    bridge, cab = build_bridge(rng)
    parts = [bridge, cab] + build_land(rng)
    for p in parts:
        p.build()
    keys = [
        ((-2600, 220, 36), (0, 0, 80), 70),
        ((-1250, 120, 30), (0, 0, 70), 60),
        ((-320, 40, 32), (0, 0, 52), 50),
        ((0, 0, 36), (300, 0, 42), 45),
        ((250, 160, 52), (0, 640, 150), 40),
        ((120, 560, 150), (0, 640, 210), 34),
        ((42, 650, 248), (0, 300, 160), 30),
        ((22, 300, 142), (0, -300, 100), 34),
        ((40, -300, 122), (0, -640, 200), 38),
        ((120, -720, 172), (4000, -2500, 50), 45),
        ((1500, -1420, 230), (6500, -3200, 100), 70),
    ]
    return {
        'name': 'ゴールデンゲートブリッジ',
        'place': 'アメリカ・サンフランシスコ',
        'caption': '全長2737m。太平洋の霧が流れ込む海峡に架かる、朱色の吊り橋。',
        'year': '1937',
        'height': '227 m',
        'time': 'sunset',
        'sun': (-0.94, 0.18, 0.1),
        'sky': {'turbidity': 5, 'rayleigh': 2.4, 'mie': 0.007, 'mieG': 0.88},
        'exposure': 0.5,
        'fog': {'color': '#d9b9a8', 'density': 0.00012},
        'glow': 0.0,
        'focus': [(0, 0, 120), (0, 640, 150), (0, -640, 150)],
        'water': [{'center': (0, 0, 0), 'size': [60000, 60000], 'color': '#2f4552', 'reflect': True, 'sea': True}],
        'path': [{'p': p, 'l': l, 'v': v} for p, l, v in keys],
        'clouds': {'height': 60, 'count': 110, 'spread': 4000, 'center': (-2600, 0), 'scale': 220, 'mist': True},
        'far': 60000,
        'speed': 1.6,
        'ao_rays': 10,
        'music': 'sunset',
    }


THUMB = dict(cam_pos=(-1100, -1500, 160), cam_target=(0, 0, 110), sun_dir=(-0.94, 0.18, 0.1),
             sun_col='#ffb878', sun_strength=3.0, lens=30)
