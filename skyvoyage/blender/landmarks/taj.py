"""タージ・マハル(インド・アグラ)— 澄んだ昼、水路に映る白い霊廟

霊廟は一辺 56.6m(四隅を切った八角形)、基壇の高さ 7m、玉ねぎ形の大円屋根の先まで 73m。
基壇の四隅に高さ 40m の尖塔(ミナレット)。南に四分庭園(チャハル・バーグ)と長い水路、
その先に赤砂岩の正門。西にモスク、東に対になる迎賓館(ジャワーブ)、北はヤムナー川。
"""

import math
import random

from mathutils import Matrix, Vector

import lib
from lib import Builder, hexcol, jitter, scale, fbm

MARBLE = hexcol('#f2ede3')
MARBLE_SH = hexcol('#e4ddd0')
INLAY = hexcol('#6b625a')
REDSTONE = hexcol('#a4553f')
REDSTONE2 = hexcol('#8e4433')
GOLD = hexcol('#c9a24a')
PL = 7.0  # 基壇の高さ


def onion(b, cx, cy, z, R, mat='marble', col=MARBLE, seg=40, finial=True):
    """玉ねぎ形の円屋根(R は最大半径)。頂点の高さ z + 1.45R あたり"""
    prof = [(0.80, 0.0), (0.93, 0.12), (1.0, 0.32), (0.99, 0.5), (0.9, 0.7), (0.72, 0.88), (0.5, 1.02),
            (0.3, 1.14), (0.14, 1.24), (0.05, 1.32), (0.0, 1.36)]
    b.lathe([(r * R, h * R) for r, h in prof], (cx, cy, z), seg=seg, mat=mat, col=col)
    if finial:
        top = z + 1.33 * R
        b.lathe([(0.0, 0), (0.12 * R, 0.04 * R), (0.16 * R, 0.1 * R), (0.06 * R, 0.16 * R),
                 (0.1 * R, 0.22 * R), (0.03 * R, 0.3 * R), (0.06 * R, 0.36 * R), (0.0, 0.5 * R)],
                (cx, cy, top), seg=12, mat='gold', col=GOLD)
        # 頂部の飾り(蓮の花びら)
        for k in range(16):
            a = 2 * math.pi * k / 16
            b.beam((cx + math.cos(a) * 0.34 * R, cy + math.sin(a) * 0.34 * R, z + 1.16 * R),
                   (cx + math.cos(a) * 0.1 * R, cy + math.sin(a) * 0.1 * R, z + 1.33 * R), 0.05 * R, 0.02 * R,
                   'marble', MARBLE_SH)


def chhatri(b, cx, cy, z, r, h, mat_col=MARBLE, dome_col=MARBLE, n=8):
    """柱の小亭(八本柱に小さな円屋根)"""
    b.cyl((cx, cy, z), (cx, cy, z + 0.5), r * 1.1, seg=n, mat='marble', col=mat_col, smooth=False)
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        x, y = cx + math.cos(a) * r * 0.9, cy + math.sin(a) * r * 0.9
        b.cyl((x, y, z + 0.5), (x, y, z + h), r * 0.08, seg=6, mat='marble', col=mat_col, caps=False)
    b.cyl((cx, cy, z + h), (cx, cy, z + h + r * 0.2), r * 1.25, r * 1.15, seg=n, mat='marble', col=mat_col, smooth=False)
    onion(b, cx, cy, z + h + r * 0.2, r * 0.85, col=dome_col, seg=16)


def side_dir(theta):
    return Matrix.Rotation(theta - math.pi / 2, 4, 'Z')


def facade(b, cx, cy, z0, width, height, theta, kind):
    """霊廟の 1 面。kind='main'(大アーチ+左右 2 段)/'chamfer'(2 段の小アーチ)"""
    n = Vector((math.cos(theta), math.sin(theta), 0))
    t = Vector((-n.y, n.x, 0))
    R = side_dir(theta)
    def M(u, z):
        p = Vector((cx, cy, 0)) + t * u + n * 0.02
        return Matrix.Translation((p.x, p.y, z)) @ R
    if kind == 'main':
        pw = 22.0
        # 大アーチ(ピシュタク)
        b.arch_panel(M(0, z0), pw, height + 2.5, 14.0, 17.5, 29.5, 7.0, 'marble', MARBLE, back=True,
                     back_col=MARBLE_SH, seg=16, pointed=True)
        # 文字の枠(暗い帯)
        for (u0, z_a, u1, z_b) in ((-pw / 2 + 0.6, z0 + 0.8, -pw / 2 + 0.6, z0 + height + 1.6),
                                   (pw / 2 - 0.6, z0 + 0.8, pw / 2 - 0.6, z0 + height + 1.6),
                                   (-pw / 2 + 0.6, z0 + height + 1.6, pw / 2 - 0.6, z0 + height + 1.6)):
            p0 = Vector((cx, cy, 0)) + t * u0 + n * 0.08
            p1 = Vector((cx, cy, 0)) + t * u1 + n * 0.08
            b.beam((p0.x, p0.y, z_a), (p1.x, p1.y, z_b), 0.5, 0.1, 'marble', INLAY)
        # 左右の 2 段の小アーチ
        sw = (width - pw) / 2
        for sgn in (-1, 1):
            u = sgn * (pw / 2 + sw / 2)
            b.arch_panel(M(u, z0), sw, height / 2, sw * 0.62, height * 0.22, height * 0.38, 3.0, 'marble', MARBLE,
                         back=True, back_col=MARBLE_SH, seg=10, pointed=True)
            b.arch_panel(M(u, z0 + height / 2), sw, height / 2, sw * 0.62, height * 0.22, height * 0.38, 3.0, 'marble',
                         MARBLE, back=True, back_col=MARBLE_SH, seg=10, pointed=True)
        # 大アーチの上の手すり壁と小尖塔(グルダスタ)
        for sgn in (-1, 1):
            p = Vector((cx, cy, 0)) + t * (sgn * pw / 2) + n * 0.4
            b.cyl((p.x, p.y, z0), (p.x, p.y, z0 + height + 6.5), 0.55, 0.45, seg=8, mat='marble', col=MARBLE)
            b.lathe([(0.7, 0), (0.75, 0.6), (0.3, 1.6), (0.0, 2.2)], (p.x, p.y, z0 + height + 6.5), seg=8,
                    mat='marble', col=MARBLE)
    else:
        b.arch_panel(M(0, z0), width, height / 2, width * 0.62, height * 0.22, height * 0.38, 3.0, 'marble', MARBLE,
                     back=True, back_col=MARBLE_SH, seg=10, pointed=True)
        b.arch_panel(M(0, z0 + height / 2), width, height / 2, width * 0.62, height * 0.22, height * 0.38, 3.0,
                     'marble', MARBLE, back=True, back_col=MARBLE_SH, seg=10, pointed=True)


def build_mausoleum(rng):
    b = Builder('taj', ao=True, ao_dist=18)
    # 基壇
    P = 47.5
    b.aabox(-P, -P, 0, P, P, PL, 'marble', MARBLE_SH)
    for k in range(4):
        # 基壇の側面の連続アーチ(浅い)
        th = math.pi / 2 * k
        R = side_dir(th)
        n = Vector((math.cos(th), math.sin(th), 0))
        tt = Vector((-n.y, n.x, 0))
        for i in range(-7, 8):
            p = n * (P + 0.02) + tt * (i * 6.2)
            M = Matrix.Translation((p.x, p.y, 0.6)) @ R
            b.arch_panel(M, 6.2, 5.8, 3.6, 2.8, 4.6, 0.5, 'marble', MARBLE_SH, back=True, seg=8, pointed=True)
    # 本体(四隅を切った八角形)
    half = 28.3
    ch = 7.8
    oct_pts = [(half, -half + ch), (half, half - ch), (half - ch, half), (-half + ch, half),
               (-half, half - ch), (-half, -half + ch), (-half + ch, -half), (half - ch, -half)]
    top = PL + 31.0
    # 中身は奥まり(アーチの凹み)のぶん小さくし、屋根だけ外形いっぱいに張る
    inner = [(x * (half - 7.4) / half, y * (half - 7.4) / half) for x, y in oct_pts]
    b.prism(inner, PL, top, 'marble', MARBLE_SH, caps=False)
    b.poly([(x, y, top) for x, y in oct_pts], 'marble', MARBLE)
    # 屋上の手すり
    b.prism(oct_pts, top, top + 1.4, 'marble', MARBLE_SH, caps=False)
    for k in range(4):
        th = math.pi / 2 * k
        n = Vector((math.cos(th), math.sin(th)))
        facade(b, n.x * half, n.y * half, PL, 2 * (half - ch), 31.0, th, 'main')
        th2 = th + math.pi / 4
        d = (half - ch / 2) * math.sqrt(2) * 0.5 + half * 0.5 - ch * 0.25
        c = Vector((math.cos(th2), math.sin(th2))) * ((half + half - ch) / 2) * math.sqrt(2) / math.sqrt(2)
        cx = (math.copysign(half, math.cos(th2)) + math.copysign(half - ch, math.cos(th2))) / 2
        cy = (math.copysign(half - ch, math.sin(th2)) + math.copysign(half, math.sin(th2))) / 2
        facade(b, cx, cy, PL, ch * math.sqrt(2), 31.0, th2, 'chamfer')
    # 円屋根の下の太鼓(ドラム)
    b.cyl((0, 0, top), (0, 0, top + 9.5), 15.2, 15.2, seg=40, mat='marble', col=MARBLE)
    b.cyl((0, 0, top + 9.5), (0, 0, top + 10.3), 16.0, 16.0, seg=40, mat='marble', col=MARBLE_SH)
    for k in range(32):
        a = 2 * math.pi * k / 32
        p = (math.cos(a) * 15.25, math.sin(a) * 15.25)
        if k % 2 == 0:
            b.beam((p[0], p[1], top + 1), (p[0], p[1], top + 8.5), 0.5, 0.15, 'marble', INLAY)
    # 大円屋根
    onion(b, 0, 0, top + 10.3, 18.2, seg=48)
    # 四隅の小亭
    for (sx, sy) in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        chhatri(b, sx * 19.5, sy * 19.5, top + 1.4, 4.6, 6.0)
    # 尖塔(ミナレット)
    for (sx, sy) in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        x, y = sx * (P - 2.5), sy * (P - 2.5)
        b.cyl((x, y, PL), (x, y, PL + 1.5), 4.0, seg=8, mat='marble', col=MARBLE_SH, smooth=False)
        z = PL + 1.5
        r = 3.1
        for k in range(3):
            h = 11.2
            b.cyl((x, y, z), (x, y, z + h), r, r * 0.92, seg=20, mat='marble', col=MARBLE)
            # 継ぎ目の黒い線
            for j in range(1, 5):
                b.cyl((x, y, z + h * j / 5 - 0.08), (x, y, z + h * j / 5 + 0.08), r * 1.005, seg=20,
                      mat='marble', col=INLAY, caps=False)
            z += h
            r *= 0.92
            # バルコニー
            b.lathe([(r * 0.95, 0), (r * 1.55, 0.6), (r * 1.6, 1.1), (r * 1.6, 1.3)], (x, y, z - 0.4), seg=20,
                    mat='marble', col=MARBLE)
            for j in range(20):
                a = 2 * math.pi * j / 20
                b.beam((x + math.cos(a) * r * 1.55, y + math.sin(a) * r * 1.55, z + 0.9),
                       (x + math.cos(a) * r * 1.55, y + math.sin(a) * r * 1.55, z + 1.9), 0.12, 0.12, 'marble', MARBLE)
            z += 1.0
        chhatri(b, x, y, z, 2.8, 3.4)
    return b


def red_hall(b, cx, cy, facing, rng):
    """モスク/ジャワーブ:赤砂岩の建物に白い 3 つの円屋根"""
    w, d, h = 58, 22, 14
    R = side_dir(facing)
    n = Vector((math.cos(facing), math.sin(facing), 0))
    t = Vector((-n.y, n.x, 0))
    M0 = Matrix.Translation((cx, cy, 0)) @ R
    b.box(M0 @ Matrix.Translation((0, 0, 4 + h / 2)), w, d, h, 'stone', REDSTONE)
    b.box(M0 @ Matrix.Translation((0, 0, 2)), w + 16, d + 16, 4, 'stone', REDSTONE2)
    # 正面のアーチ(中央が大きい)
    for i, (u, aw, big) in enumerate(((-19, 9, False), (-9.5, 9, False), (0, 16, True), (9.5, 9, False), (19, 9, False))):
        if big:
            continue
        p = Vector((cx, cy, 0)) + n * (d / 2 + 0.02) + t * u
        b.arch_panel(Matrix.Translation((p.x, p.y, 4)) @ R, aw, h * 0.85, aw * 0.6, h * 0.35, h * 0.65, 2.5,
                     'stone', REDSTONE, back=True, back_col=REDSTONE2, seg=10, pointed=True)
    p = Vector((cx, cy, 0)) + n * (d / 2 + 1.0) + t * 0
    b.arch_panel(Matrix.Translation((p.x, p.y, 4)) @ R, 14, h + 4, 8.5, h * 0.55, h * 0.95, 4.0, 'stone', REDSTONE,
                 back=True, back_col=REDSTONE2, seg=12, pointed=True)
    b.box(Matrix.Translation((p.x - n.x * 0.5, p.y - n.y * 0.5, 4 + (h + 4) / 2)) @ R, 14.4, 1.0, h + 4, 'stone', REDSTONE)
    # 白い大理石の縁取り
    for u in (-7.2, 7.2):
        q = p + t * u + n * 0.05
        b.beam((q.x, q.y, 4), (q.x, q.y, 4 + h + 4), 0.4, 0.2, 'marble', MARBLE)
    # 3 つの円屋根
    for u, R0 in ((-17, 5.0), (0, 7.0), (17, 5.0)):
        q = Vector((cx, cy, 0)) + t * u - n * 1.0
        b.cyl((q.x, q.y, 4 + h), (q.x, q.y, 4 + h + 3), R0 * 0.8, seg=24, mat='marble', col=MARBLE)
        onion(b, q.x, q.y, 4 + h + 3, R0, seg=28)
    # 四隅の八角塔
    for su in (-1, 1):
        for sn in (-1, 1):
            q = Vector((cx, cy, 0)) + t * (su * (w / 2)) + n * (sn * d / 2)
            b.cyl((q.x, q.y, 4), (q.x, q.y, 4 + h + 4), 1.8, seg=8, mat='stone', col=REDSTONE2, smooth=False)
            chhatri(b, q.x, q.y, 4 + h + 4, 1.9, 2.6, mat_col=REDSTONE, dome_col=MARBLE)


def build_gate(b, rng):
    cx, cy = 0, -392
    w, d, h = 42, 34, 23
    b.aabox(cx - w / 2, cy - d / 2, 0, cx + w / 2, cy + d / 2, h, 'stone', REDSTONE)
    for sgn in (-1, 1):
        R = side_dir(math.pi / 2 if sgn > 0 else -math.pi / 2)
        p = (cx, cy + sgn * (d / 2 + 0.02))
        b.arch_panel(Matrix.Translation((p[0], p[1], 0)) @ R, 22, h, 12, 11, 19.5, 7, 'stone', REDSTONE,
                     back=True, back_col=REDSTONE2, seg=14, pointed=True)
        # 白い縁取り
        for u in (-10.4, 10.4):
            b.beam((cx + u, p[1] + sgn * 0.05, 0.5), (cx + u, p[1] + sgn * 0.05, h - 0.6), 0.5, 0.2, 'marble', MARBLE)
        b.beam((cx - 10.4, p[1] + sgn * 0.05, h - 0.6), (cx + 10.4, p[1] + sgn * 0.05, h - 0.6), 0.5, 0.2, 'marble', MARBLE)
        for u in (-15.5, 15.5):
            for zz in (2, 12):
                b.arch_panel(Matrix.Translation((cx + u, p[1], zz)) @ R, 7, 9, 4.4, 4.5, 7.4, 1.6, 'stone',
                             REDSTONE, back=True, back_col=REDSTONE2, seg=8, pointed=True)
    # 屋上の小さな円屋根の列と四隅の塔
    for i in range(11):
        x = cx - 13 + i * 2.6
        for sgn in (-1, 1):
            chhatri(b, x, cy + sgn * (d / 2 - 1.5), h, 1.1, 1.6, mat_col=MARBLE, dome_col=MARBLE)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = cx + sx * w / 2, cy + sy * d / 2
            b.cyl((x, y, 0), (x, y, h + 4), 2.4, seg=8, mat='stone', col=REDSTONE2, smooth=False)
            chhatri(b, x, y, h + 4, 2.4, 3.2, mat_col=REDSTONE, dome_col=MARBLE)


def build_site(rng):
    site = Builder('taj_site', ao=True, ao_dist=15)
    red_hall(site, -138, 0, 0.0, rng)        # モスク(東を向く)
    red_hall(site, 138, 0, math.pi, rng)     # ジャワーブ(西を向く)
    build_gate(site, rng)
    # 川沿いの赤砂岩のテラス
    site.aabox(-175, -32, -6, 175, 60, 4, 'stone', REDSTONE2)
    site.aabox(-175, 58, -8, 175, 62, 4.6, 'stone', REDSTONE)
    # 庭の周りの塀と八角の角塔
    for (x0, y0, x1, y1) in ((-152, -380, -148, -30), (148, -380, 152, -30), (-152, -382, -21, -378), (21, -382, 152, -378)):
        site.aabox(x0, y0, 0, x1, y1, 6.5, 'stone', REDSTONE)
    for (x, y) in ((-150, -380), (150, -380), (-150, -32), (150, -32)):
        site.cyl((x, y, 0), (x, y, 12), 4, seg=8, mat='stone', col=REDSTONE2, smooth=False)
        chhatri(site, x, y, 12, 4, 4.5, mat_col=REDSTONE, dome_col=MARBLE)
    # 水路の縁(大理石)と中央の池
    def rim(x0, y0, x1, y1):
        site.aabox(x0, y0, 0, x1, y1, 0.7, 'marble', MARBLE_SH)
    rim(-4.5, -370, -3.0, -40)
    rim(3.0, -370, 4.5, -40)
    rim(-150, -207, -10, -205.5)
    rim(-150, -194.5, -10, -193)
    rim(10, -207, 150, -205.5)
    rim(10, -194.5, 150, -193)
    site.aabox(-12, -212, 0, 12, -188, 1.2, 'marble', MARBLE_SH)
    # 噴水の小さな噴き口
    for y in range(-360, -50, 12):
        if abs(y + 200) < 14:
            continue
        site.cyl((0, y, 0.2), (0, y, 1.0), 0.25, seg=6, mat='marble', col=MARBLE)
    return site


def build_ground(rng):
    def h(x, y):
        if y > 62:
            # 川へ下る
            return -9.0 if y > 90 else -9.0 * (y - 62) / 28
        return 0.0

    def col(x, y, z, s):
        if y > 70:
            return jitter(hexcol('#a28f6c'), 0.08)
        if -380 < y < -30 and abs(x) < 150:
            # 庭:芝生と赤砂岩の道
            if abs(x) < 10 or abs(y + 200) < 10:
                return jitter(hexcol('#b56b4f'), 0.05)
            if (abs(x) - 75) ** 2 < 25 or (abs(y + 200) - 85) ** 2 < 25:
                return jitter(hexcol('#b56b4f'), 0.05)
            return jitter(hexcol('#5c7a35'), 0.08)
        return jitter(lib.mix(hexcol('#b8a27a'), hexcol('#8d8a5a'), 0.5 + 0.5 * fbm(x / 300, y / 300, 2)), 0.07)

    g = lib.terrain('agra_ground', -2600, -2600, 2600, 2600, 130, 130, h, col, skirt=20)
    garden = lib.terrain('garden', -150, -380, 150, -30, 120, 140, lambda x, y: 0.1, col)
    # 庭の木と糸杉、町の木(インスタンス)
    for y in range(-365, -45, 7):
        if abs(y + 200) < 16:
            continue
        for x in (-9.5, 9.5):
            lib.add_tree('cypress', x, y, 0, 9 + rng.random() * 2, jitter(hexcol('#24402a'), 0.1, rng))
    for i in range(380):
        x = -145 + rng.random() * 290
        y = -375 + rng.random() * 340
        if abs(x) < 16 or abs(y + 200) < 16:
            continue
        lib.add_tree('round', x, y, 0, 6 + rng.random() * 4, jitter(hexcol('#4b6a2e'), 0.15, rng))
    # 町(低い建物と木)
    town = Builder('agra_town', ao=False)
    walls = ['#d9c7a5', '#c9b48e', '#e0d2b6', '#bfa784', '#d4b896', '#e6dccb']
    n = 0
    while n < 3200:
        x = -2400 + rng.random() * 4800
        y = -2400 + rng.random() * 2300
        if abs(x) < 260 and y > -560:
            continue
        w = 8 + rng.random() * 12
        d = 8 + rng.random() * 12
        hh = lib.floors_h(4 + rng.random() * 9)
        wc = jitter(hexcol(rng.choice(walls)), 0.06, rng)
        lib.facade_box(town, x, y, -1, x + w, y + d, hh, wc, base=0.0)
        if abs(x) < 1200 and y > -1400:
            lib.roof_clutter(town, [(x, y), (x + w, y), (x + w, y + d), (x, y + d)], hh, rng, 'tank', wc)
        n += 1
    for i in range(5000):
        x = -2500 + rng.random() * 5000
        y = -2500 + rng.random() * 5000
        if (abs(x) < 160 and -390 < y < 70) or 65 < y < 420:
            continue
        lib.add_tree('round', x, y, 0 if y < 60 else -9, 7 + rng.random() * 7, jitter(hexcol('#536d33'), 0.15, rng))
    return [g, garden, town]


def build():
    rng = random.Random(1653)
    random.seed(1653)
    # アグラの町:小さな窓、ところどころのバルコニー、屋上の手すり壁とタンク
    lib.FACADE.update(gf=3.4, fl=3.1, bay=3.0, sill=1.0, ww=1.0, wh=1.4, shut=0, balc=2, shop=1,
                      lit=0.3, ribbon=0, pediment=0)
    parts = [build_mausoleum(rng), build_site(rng)] + build_ground(rng)
    for p in parts:
        p.build()
    keys = [
        ((0, -780, 42), (0, 0, 40), 40),
        ((0, -470, 40), (0, 0, 40), 32),
        ((0, -320, 14), (0, 0, 36), 24),
        ((0, -170, 11), (0, 0, 46), 22),
        ((6, -78, 28), (0, 0, 58), 20),
        ((22, -40, 60), (0, 0, 74), 18),
        ((6, 2, 98), (0, 80, 50), 18),
        ((-44, 70, 72), (-130, 0, 22), 22),
        ((-185, 50, 42), (-138, 0, 22), 24),
        ((-215, -190, 58), (0, 0, 42), 28),
        ((-110, -470, 92), (0, 0, 50), 40),
    ]
    return {
        'name': 'タージ・マハル',
        'place': 'インド・アグラ',
        'caption': '皇帝が亡き妃のために22年かけて建てた、白大理石の霊廟。',
        'year': '1653',
        'height': '73 m',
        'time': 'noon',
        'sun': (0.35, -0.55, 0.75),
        'sky': {'turbidity': 4, 'rayleigh': 1.6, 'mie': 0.006, 'mieG': 0.8},
        'exposure': 0.42,
        'fog': {'color': '#d9d0bd', 'density': 0.00035},
        'glow': 0.0,
        'focus': [(0, 0, 45)],
        'water': [
            {'center': (0, -205, 0.25), 'size': [6, 330], 'color': '#41606a', 'reflect': True},
            {'center': (-80, -200, 0.25), 'size': [140, 11], 'color': '#41606a'},
            {'center': (80, -200, 0.25), 'size': [140, 11], 'color': '#41606a'},
            {'center': (0, -200, 0.9), 'size': [22, 22], 'color': '#41606a'},
            {'center': (0, 700, -6.0), 'size': [6000, 1200], 'color': '#55605a'},
        ],
        'path': [{'p': p, 'l': l, 'v': v} for p, l, v in keys],
        'clouds': {'height': 2200, 'count': 30, 'spread': 9000, 'center': (0, 0), 'scale': 700},
        'ao_rays': 12,
        'music': 'journey',
    }


THUMB = dict(cam_pos=(-200, -230, 40), cam_target=(0, 0, 38), sun_dir=(0.35, -0.55, 0.75),
             sun_col='#fff6e6', sun_strength=3.6, lens=38)
