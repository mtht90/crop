"""エッフェル塔(パリ)— 夕暮れ、塔に明かりがともる時間

高さ 330m(アンテナ込み)、足元は一辺 125m。4 本の脚は 2 階(115.7m)の上で 1 本にまとまる。
脚・柱身はどれも「太い隅柱+X 字の斜材+その中の細かい格子」でできている。
塔を原点に、シャン・ド・マルス公園が -Y、セーヌ川が +Y、その先にトロカデロ。
"""

import math
import random

from mathutils import Matrix, Vector

import lib
from lib import Builder, hexcol, jitter, scale

IRON = hexcol('#6e5845')
IRON_DARK = hexcol('#4f3f31')
FLOOR1 = 57.6
FLOOR2 = 115.7
FLOOR3 = 276.0


def W(z):
    """塔の外側の半幅(高さ z での)"""
    return 5.0 + 57.5 * math.exp(-z / 85.0)


def S(z):
    """脚 1 本の太さ(正方形の一辺)。2 階で脚どうしがくっつく"""
    t = min(1.0, z / FLOOR2)
    return 26.0 - 5.5 * t ** 1.4


def rot(p, k):
    """原点まわりに 90°×k 回す(4 本の脚を同じ作りにする)"""
    x, y, z = p
    for _ in range(k % 4):
        x, y = -y, x
    return (x, y, z)


def panel(b, p00, p10, p01, p11, w_main, w_fine, col, fine=True):
    """四角い面(下 2 点・上 2 点)に X 字の斜材と細かい格子を張る"""
    b.beam(p00, p11, w_main, w_main * 0.7, 'glow_warm', col)
    b.beam(p10, p01, w_main, w_main * 0.7, 'glow_warm', col)
    if fine:
        # 2×2 の小区画それぞれに細い X
        def lerp(a, c, t):
            return tuple(a[i] + (c[i] - a[i]) * t for i in range(3))
        for i in range(2):
            for j in range(2):
                u0, u1 = i / 2, (i + 1) / 2
                v0, v1 = j / 2, (j + 1) / 2
                a = lerp(lerp(p00, p10, u0), lerp(p01, p11, u0), v0)
                c = lerp(lerp(p00, p10, u1), lerp(p01, p11, u1), v0)
                d = lerp(lerp(p00, p10, u0), lerp(p01, p11, u0), v1)
                e = lerp(lerp(p00, p10, u1), lerp(p01, p11, u1), v1)
                b.beam(a, e, w_fine, w_fine, 'glow_warm', scale(col, 0.92))
                b.beam(c, d, w_fine, w_fine, 'glow_warm', scale(col, 0.92))


def build_tower(rng):
    b = Builder('eiffel_tower', ao=True, ao_dist=25.0)

    # ---- 4 本の脚(0〜2 階)
    levels = [0.0]
    z = 0.0
    while z < FLOOR2 - 1:
        z = min(FLOOR2, z + 6.8 - z * 0.012)
        levels.append(z)
    for k in range(4):
        def corners(z):
            w, s = W(z), S(z)
            return [rot(p, k) for p in [(w, w, z), (w - s, w, z), (w - s, w - s, z), (w, w - s, z)]]
        for li in range(len(levels) - 1):
            za, zb = levels[li], levels[li + 1]
            ca, cb = corners(za), corners(zb)
            # 隅柱(太い)
            for c in range(4):
                b.beam(ca[c], cb[c], 2.2 - za * 0.008, 2.2 - za * 0.008, 'glow_warm', IRON_DARK)
            # 4 面に格子
            for c in range(4):
                c2 = (c + 1) % 4
                panel(b, ca[c], ca[c2], cb[c], cb[c2], 0.75, 0.28, IRON, fine=True)
            # 水平の帯
            for c in range(4):
                b.beam(cb[c], cb[(c + 1) % 4], 0.9, 1.2, 'glow_warm', IRON_DARK)
        # 足もとの石の台
        w0, s0 = W(0), S(0)
        cx, cy, _ = rot((w0 - s0 / 2, w0 - s0 / 2, 0), k)
        b.aabox(cx - s0 / 2 - 2, cy - s0 / 2 - 2, -1.5, cx + s0 / 2 + 2, cy + s0 / 2 + 2, 2.2,
                'stone', hexcol('#b9ad97'))

    # ---- 1 階の下の大アーチ(4 面)
    for k in range(4):
        segs = 28
        prev_i = prev_o = None
        for i in range(segs + 1):
            t = math.pi * i / segs
            z0 = 12.0
            inner_half = W(z0) - S(z0) - 0.5
            x = math.cos(t) * inner_half
            zi = z0 + math.sin(t) * (FLOOR1 - 9 - z0)
            zo = zi + 3.6 - 1.6 * math.sin(t)
            pi_ = rot((x, W(zi) + 0.4, zi), k)
            po = rot((x, W(zo) + 0.4, zo), k)
            if prev_i:
                b.beam(prev_i, pi_, 0.9, 1.4, 'glow_warm', IRON_DARK)
                b.beam(prev_o, po, 0.7, 1.4, 'glow_warm', IRON_DARK)
                b.beam(prev_i, po, 0.35, 0.35, 'glow_warm', IRON)
            prev_i, prev_o = pi_, po
            # アーチの上から床までをつなぐ細い縦材
            if i % 3 == 0 and 0 < i < segs:
                top = rot((x, W(FLOOR1 - 2) + 0.4, FLOOR1 - 2), k)
                b.beam(po, top, 0.3, 0.3, 'glow_warm', IRON)

    # ---- 柱身(2 階〜3 階)
    lv = [FLOOR2]
    z = FLOOR2
    while z < FLOOR3 - 1:
        z = min(FLOOR3, z + 7.5)
        lv.append(z)
    for li in range(len(lv) - 1):
        za, zb = lv[li], lv[li + 1]
        wa, wb = W(za), W(zb)
        ca = [(wa, wa, za), (-wa, wa, za), (-wa, -wa, za), (wa, -wa, za)]
        cb = [(wb, wb, zb), (-wb, wb, zb), (-wb, -wb, zb), (wb, -wb, zb)]
        for c in range(4):
            b.beam(ca[c], cb[c], 1.8 - (za - FLOOR2) * 0.004, 1.8, 'glow_warm', IRON_DARK)
            # 隅柱のすぐ内側にもう 1 本(太く見せる二重の柱)
            ia = (ca[c][0] * 0.82, ca[c][1] * 0.82, za)
            ib = (cb[c][0] * 0.82, cb[c][1] * 0.82, zb)
            b.beam(ia, ib, 0.9, 0.9, 'glow_warm', IRON_DARK)
        for c in range(4):
            c2 = (c + 1) % 4
            panel(b, ca[c], ca[c2], cb[c], cb[c2], 0.6, 0.22, IRON, fine=(zb - za) > 4)
            b.beam(cb[c], cb[c2], 0.6, 0.8, 'glow_warm', IRON_DARK)
        # 中の十字(剛性のための筋交い)
        if li % 2 == 0:
            b.beam(cb[0], cb[2], 0.35, 0.35, 'glow_warm', IRON_DARK)
            b.beam(cb[1], cb[3], 0.35, 0.35, 'glow_warm', IRON_DARK)

    # ---- 1 階(展望台と回廊)
    w1 = W(FLOOR1) + 2.0
    inner = 15.0
    fl = hexcol('#5c4a3a')
    for k in range(4):
        # 床の枠(四辺の帯)
        p = [rot(q, k) for q in [(-w1, w1 - 10, 0), (w1, w1 - 10, 0)]]
        x0, y0 = min(p[0][0], p[1][0]), min(p[0][1], p[1][1])
        x1, y1 = max(p[0][0], p[1][0]), max(p[0][1], p[1][1])
    b.aabox(-w1, w1 - 9, FLOOR1 - 4, w1, w1, FLOOR1, 'glow_warm', fl)
    b.aabox(-w1, -w1, FLOOR1 - 4, w1, -w1 + 9, FLOOR1, 'glow_warm', fl)
    b.aabox(w1 - 9, -w1 + 9, FLOOR1 - 4, w1, w1 - 9, FLOOR1, 'glow_warm', fl)
    b.aabox(-w1, -w1 + 9, FLOOR1 - 4, -w1 + 9, w1 - 9, FLOOR1, 'glow_warm', fl)
    # 名前の刻まれた飾り帯(外側に張り出した帯と小さなアーチ列)
    for k in range(4):
        n = 18
        for i in range(n):
            x = -w1 + (i + 0.5) * (2 * w1 / n)
            M = Matrix.Translation(rot((x, w1 + 0.6, FLOOR1 - 3.4), k)) @ Matrix.Rotation(math.pi / 2 * k, 4, 'Z')
            b.box(M, 2 * w1 / n - 0.5, 0.4, 0.6, 'glow_warm', IRON_DARK)
        b.beam(rot((-w1, w1 + 0.8, FLOOR1 - 1.6), k), rot((w1, w1 + 0.8, FLOOR1 - 1.6), k), 1.6, 0.8, 'glow_warm', IRON)
    # ガラスの建物と手すり
    gl = hexcol('#2c3b45')
    for k in range(4):
        a = rot((-w1 + 4, w1 - 3.5, FLOOR1), k)
        c = rot((w1 - 4, w1 - 3.5, FLOOR1), k)
        b.beam((a[0], a[1], FLOOR1 + 2.4), (c[0], c[1], FLOOR1 + 2.4), 4.8, 4.0, 'glass', gl, caps=True)
        b.beam((a[0], a[1], FLOOR1 + 5.0), (c[0], c[1], FLOOR1 + 5.0), 0.4, 6.0, 'glow_warm', IRON_DARK)
        ra = rot((-w1, w1, FLOOR1 + 1.2), k)
        rc = rot((w1, w1, FLOOR1 + 1.2), k)
        b.beam(ra, rc, 0.15, 0.15, 'glow_warm', IRON_DARK)
        n = 40
        for i in range(n + 1):
            x = -w1 + i * 2 * w1 / n
            b.beam(rot((x, w1, FLOOR1), k), rot((x, w1, FLOOR1 + 2.4), k), 0.12, 0.12, 'glow_warm', IRON_DARK)

    # ---- 2 階
    w2 = W(FLOOR2) + 2.5
    b.aabox(-w2, -w2, FLOOR2 - 3, w2, w2, FLOOR2, 'glow_warm', fl)
    b.aabox(-w2 + 3, -w2 + 3, FLOOR2, w2 - 3, w2 - 3, FLOOR2 + 4.5, 'glass', gl)
    b.aabox(-w2 + 2.5, -w2 + 2.5, FLOOR2 + 4.5, w2 - 2.5, w2 - 2.5, FLOOR2 + 5.2, 'glow_warm', IRON_DARK)
    for k in range(4):
        n = 24
        for i in range(n + 1):
            x = -w2 + i * 2 * w2 / n
            b.beam(rot((x, w2, FLOOR2), k), rot((x, w2, FLOOR2 + 2.2), k), 0.12, 0.12, 'glow_warm', IRON_DARK)
        b.beam(rot((-w2, w2, FLOOR2 + 2.2), k), rot((w2, w2, FLOOR2 + 2.2), k), 0.15, 0.15, 'glow_warm', IRON_DARK)
        # 張り出しの飾りの持ち送り
        for i in range(8):
            x = -w2 + (i + 0.5) * 2 * w2 / 8
            b.beam(rot((x, w2 - 0.5, FLOOR2 - 6), k), rot((x, w2 + 0.3, FLOOR2 - 0.5), k), 0.4, 0.4, 'glow_warm', IRON)

    # ---- 中間の小さな床(160m 付近)
    for zz in (160.0, 200.0):
        w = W(zz) + 0.6
        b.aabox(-w, -w, zz - 1.2, w, w, zz, 'glow_warm', IRON_DARK)

    # ---- 3 階(頂上の展望室)
    w3 = 8.6
    b.aabox(-w3 - 1.5, -w3 - 1.5, FLOOR3 - 2.2, w3 + 1.5, w3 + 1.5, FLOOR3, 'glow_warm', fl)
    b.aabox(-w3, -w3, FLOOR3, w3, w3, FLOOR3 + 6.5, 'glass', hexcol('#3a4a55'))
    b.aabox(-w3 - 0.8, -w3 - 0.8, FLOOR3 + 6.5, w3 + 0.8, w3 + 0.8, FLOOR3 + 7.4, 'glow_warm', IRON_DARK)
    for k in range(4):
        n = 10
        for i in range(n + 1):
            x = -w3 + i * 2 * w3 / n
            b.beam(rot((x, w3 + 0.1, FLOOR3), k), rot((x, w3 + 0.1, FLOOR3 + 6.5), k), 0.25, 0.25, 'glow_warm', IRON_DARK)
        # 屋上の手すりと格子
        for i in range(n + 1):
            x = -w3 + i * 2 * w3 / n
            b.beam(rot((x, w3 + 0.6, FLOOR3 + 7.4), k), rot((x, w3 + 0.6, FLOOR3 + 9.4), k), 0.12, 0.12, 'glow_warm', IRON_DARK)
    # 灯台部屋と屋根
    b.aabox(-4.6, -4.6, FLOOR3 + 7.4, 4.6, 4.6, FLOOR3 + 13.0, 'glow_warm', IRON)
    b.lathe([(4.2, 0), (4.4, 0.5), (3.2, 2.5), (2.0, 4.0), (1.4, 5.5)], (0, 0, FLOOR3 + 13.0), seg=16,
            mat='glow_warm', col=IRON_DARK)
    # 灯台(回る光の元)
    b.cyl((0, 0, FLOOR3 + 18.5), (0, 0, FLOOR3 + 21.5), 1.6, 1.6, seg=12, mat='glow_lamp', col=hexcol('#fff2c8'))
    b.lathe([(1.8, 0), (1.2, 1.5), (0.6, 3.0)], (0, 0, FLOOR3 + 21.5), seg=12, mat='glow_warm', col=IRON_DARK)
    # アンテナ(赤と白)
    z = FLOOR3 + 24.5
    r = 0.9
    i = 0
    while z < 330:
        z2 = min(330, z + 4.0)
        col = hexcol('#d23a2f') if i % 2 == 0 else hexcol('#e8e4dc')
        b.cyl((0, 0, z), (0, 0, z2), r, r * 0.95, seg=8, mat='paint', col=col, caps=False)
        z = z2
        r *= 0.93
        i += 1
    # 板状アンテナ
    for k in range(4):
        b.box(Matrix.Translation(rot((0, 1.4, FLOOR3 + 34), k)) @ Matrix.Rotation(math.pi / 2 * k, 4, 'Z'),
              1.6, 0.4, 3.0, 'paint', hexcol('#e8e4dc'))
    return b


def build_city(rng):
    """セーヌ左岸・右岸の街(オスマン様式の 6〜7 階建てと灰色の屋根)"""
    near = Builder('paris_near', ao=False)
    far = Builder('paris_far', ao=False)
    walls = ['#e7dcc6', '#ded2ba', '#ece3d1', '#d9cdb3', '#e3d6bd']
    roofs = ['#6c7884', '#5e6873', '#7a858f', '#55606b']

    def blocked(x, y):
        # 公園・川・トロカデロ・塔のまわりなどは建てない
        if abs(x) < 170 and -1050 < y < 170:
            return True  # シャン・ド・マルス
        if 150 < y < 360:
            return True  # セーヌ
        if abs(x) < 360 and 340 < y < 820:
            return True  # トロカデロの庭と宮殿
        if abs(x) < 300 and -1250 < y < -980:
            return True  # 士官学校
        if 1050 < x < 1550 and -1150 < y < -250:
            return True  # アンヴァリッド
        return False

    gx = 115.0
    gy = 95.0
    R = 3200.0
    j = -int(R / gy)
    while j <= int(R / gy):
        i = -int(R / gx)
        while i <= int(R / gx):
            x0 = i * gx + 14
            y0 = j * gy + 12
            x1 = x0 + gx - 28
            y1 = y0 + gy - 24
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            # セーヌの北(右岸)は少しななめの街路
            d = math.hypot(cx, cy)
            if d < R and not blocked(cx, cy) and not blocked(x0, y0) and not blocked(x1, y1):
                if d < 1300:
                    lib.city_block_buildings(near, x0, y0, x1, y1, rng, 17, 24, walls, roofs,
                                             roof='mansard', mansard=True, lot=(14, 26), detail=d < 800)
                else:
                    # 遠くは区画をまとめて簡単に
                    h = lib.floors_h(18 + rng.random() * 6, top=0.0)
                    lib.facade_box(far, x0, y0, -2, x1, y1, h, jitter(hexcol(rng.choice(walls)), 0.07, rng), base=0.0, cap=None)
                    far.aabox(x0 + 4, y0 + 4, h, x1 - 4, y1 - 4, h + 4, 'roof', jitter(hexcol(rng.choice(roofs)), 0.07, rng))
            i += 1
        j += 1
    return near, far


def build_landmarks_around(rng):
    b = Builder('paris_monuments', ao=True, ao_dist=30)
    stone = hexcol('#e3d7bf')
    # 士官学校(シャン・ド・マルスの奥)
    b.aabox(-230, -1180, 0, 230, -1110, 22, 'stone', stone)
    b.aabox(-70, -1120, 0, 70, -1090, 28, 'stone', stone)
    for i in range(10):
        x = -45 + i * 10
        b.cyl((x, -1088, 2), (x, -1088, 24), 1.3, seg=10, mat='stone', col=hexcol('#ece2cd'))
    b.prism([(-40, -1115), (40, -1115), (0, -1085)], 28, 34, 'stone', stone)
    b.lathe([(12, 0), (12, 6), (11, 9), (8, 13), (4, 15.5), (0, 16)], (0, -1110, 28), seg=24,
            mat='roof', col=hexcol('#5c6670'))
    # アンヴァリッドの金の円屋根
    ix, iy = 1300, -700
    b.aabox(ix - 120, iy - 220, 0, ix + 120, iy + 300, 22, 'stone', stone)
    b.aabox(ix - 40, iy - 280, 0, ix + 40, iy - 220, 30, 'stone', stone)
    b.lathe([(26, 0), (26, 22), (24, 22), (24, 40), (22, 42)], (ix, iy - 250, 30), seg=32, mat='stone', col=stone)
    b.lathe([(24, 0), (23.5, 8), (21, 16), (16, 23), (8, 28), (3, 29.5), (0, 30)], (ix, iy - 250, 72), seg=32,
            mat='gold', col=hexcol('#c9a24a'))
    for k in range(16):
        a = 2 * math.pi * k / 16
        b.beam((ix + math.cos(a) * 22.5, iy - 250 + math.sin(a) * 22.5, 80),
               (ix + math.cos(a) * 9, iy - 250 + math.sin(a) * 9, 99.5), 1.0, 0.6, 'gold', hexcol('#d8b45a'))
    b.cyl((ix, iy - 250, 101), (ix, iy - 250, 107), 2.5, 1.5, seg=12, mat='gold', col=hexcol('#d8b45a'))
    b.cyl((ix, iy - 250, 107), (ix, iy - 250, 118), 0.6, 0.1, seg=8, mat='gold', col=hexcol('#e0c070'))
    # モンパルナス・タワー(遠くの黒い高層ビル)
    mx, my = 1250, -2350
    b.prism([(mx - 30, my - 16), (mx + 30, my - 16), (mx + 34, my + 16), (mx - 34, my + 16)], 0, 210, 'glass', hexcol('#23272c'))
    # シャイヨー宮(トロカデロの 2 つの弧)
    cx, cy = 0, 960
    R0, R1 = 330, 356
    for side in (-1, 1):
        a0 = math.radians(90 + side * 14)
        a1 = math.radians(90 + side * 52)
        n = 22
        for i in range(n):
            t0 = a0 + (a1 - a0) * i / n
            t1 = a0 + (a1 - a0) * (i + 1) / n
            pts = [(cx + math.cos(t0) * R0, cy - math.sin(t0) * R0), (cx + math.cos(t1) * R0, cy - math.sin(t1) * R0),
                   (cx + math.cos(t1) * R1, cy - math.sin(t1) * R1), (cx + math.cos(t0) * R1, cy - math.sin(t0) * R1)]
            if side < 0:
                pts = list(reversed(pts))
            b.prism(pts, 28, 52, 'stone', jitter(stone, 0.03, rng))
            b.prism(pts, 52, 54, 'stone', scale(stone, 0.85))
        # 先端の大きな塊(パビリオン)
        ax = cx + math.cos(a0) * (R0 + R1) / 2
        ay = cy - math.sin(a0) * (R0 + R1) / 2
        b.aabox(ax - 26, ay - 30, 28, ax + 26, ay + 18, 58, 'stone', stone)
    # 段々の庭(トロカデロ公園)とワルシャワの噴水の縁
    for k in range(6):
        y0 = 380 + k * 70
        b.aabox(-150, y0, -2, 150, y0 + 70, 3 + k * 4.5, 'ground', hexcol('#5d7b45'))
    b.aabox(-40, 380, 0, 40, 560, 3.2, 'stone', hexcol('#cfc4ad'))
    return b


def build_ground(rng):
    def h(x, y):
        # セーヌの川床
        if 170 < y < 340:
            return -9.0
        if 160 < y <= 170 or 340 <= y < 350:
            return -9.0 + (1 - min(abs(y - 170), abs(y - 340)) / 10) * 0 + 0
        return 0.0 + max(0, (y - 400) / 500) * 30 if abs(x) > 380 and y > 400 else 0.0

    grass = hexcol('#4f6e3a')
    gravel = hexcol('#c9b893')
    street = hexcol('#5d5a57')

    def col(x, y, z, s):
        if 165 < y < 345:
            return hexcol('#3a3a32')
        if abs(x) < 120 and -1000 < y < -60:
            # 芝生と砂利道
            if abs(x) < 8 or (abs(x) > 50 and abs(x) < 62) or abs(x) > 112:
                return jitter(gravel, 0.05)
            if int((y + 1000) / 110) % 2 == 0 and abs(((y + 1000) % 110) - 55) > 50:
                return jitter(gravel, 0.05)
            return jitter(grass, 0.08)
        if math.hypot(x, y) < 140:
            return jitter(gravel, 0.04)
        if abs(x) < 360 and 360 < y < 820:
            return jitter(hexcol('#58773f'), 0.08)
        return jitter(street, 0.05)

    t = lib.terrain('paris_ground', -3400, -3400, 3400, 3400, 170, 170, h, col, mat='ground', skirt=20)
    # 塔のまわりは細かく(芝生の模様)
    t2 = lib.terrain('paris_park', -130, -1010, 130, 150, 52, 232, lambda x, y: 0.25, col, mat='ground')
    # 岸壁と木
    trees = Builder('paris_trees', ao=False)
    quay = Builder('paris_quay', ao=True, ao_dist=15)
    for yy in (170, 340):
        quay.aabox(-3400, yy - 2 if yy == 170 else yy, -9, 3400, yy + 2 if yy == 340 else yy + 0, 1.2,
                   'stone', hexcol('#bdb29c'))
    for x in range(-3300, 3300, 14):
        for yy in (155, 357):
            if abs(x) < 30:
                continue
            lib.tree_round(trees, x + rng.random() * 3, yy + rng.random() * 3, 0, 14 + rng.random() * 4, rng,
                           col=hexcol('#4a6a34'))
    for y in range(-980, -80, 13):
        for xx in (-118, -104, 104, 118):
            lib.tree_round(trees, xx + rng.random() * 2, y + rng.random() * 2, 0, 15 + rng.random() * 3, rng,
                           col=hexcol('#466633'))
    # イエナ橋
    bridge = Builder('pont_iena', ao=True, ao_dist=20)
    bs = hexcol('#cfc4ad')
    bridge.aabox(-17, 165, -1, 17, 345, 1.0, 'stone', bs)
    for k in range(5):
        y0 = 170 + k * 34
        M = Matrix.Translation((-17, y0 + 17, -9)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z')
        bridge.arch_panel(M, 34, 10, 28, 0.5, 8.0, 34, 'stone', bs, back=False, seg=12)
        bridge.aabox(-18, y0 - 2, -9, 18, y0 + 2, 1, 'stone', bs)
        # 柱の上の騎馬像の台座
    for (x, y) in ((-15, 168), (15, 168), (-15, 342), (15, 342)):
        bridge.aabox(x - 3, y - 3, 1, x + 3, y + 3, 7, 'stone', bs)
        bridge.aabox(x - 2, y - 1.5, 7, x + 2, y + 1.5, 10, 'iron', hexcol('#4a4a44'))
    return [t, t2, trees, quay, bridge]


def build():
    rng = random.Random(1889)
    random.seed(1889)
    # オスマン様式:背の高いフランス窓、2 階と 5 階に通しのバルコニー、石の庇
    lib.FACADE.update(gf=4.6, fl=3.2, bay=3.1, sill=0.3, ww=1.3, wh=2.3, shut=0, balc=1, shop=1,
                      lit=0.55, ribbon=0, pediment=1)
    tower = build_tower(rng)
    near, far = build_city(rng)
    mon = build_landmarks_around(rng)
    parts = build_ground(rng)
    for p in [tower, near, far, mon] + parts:
        p.build()
    keys = [
        ((-1100, 250, 22), (-200, 120, 40), 60),
        ((-600, 255, 24), (-60, 60, 70), 50),
        ((-260, 215, 36), (0, 0, 90), 38),
        ((-125, 80, 58), (0, 0, 80), 30),
        ((-70, -95, 82), (0, 0, 100), 28),
        ((75, -125, 128), (0, 0, 150), 28),
        ((140, 25, 182), (0, 0, 200), 28),
        ((70, 120, 240), (0, 0, 260), 26),
        ((-55, 75, 300), (0, 0, 300), 24),
        ((-110, -120, 318), (0, -500, 120), 30),
        ((-60, -520, 260), (0, -1200, 60), 45),
        ((20, -1100, 230), (100, -2200, 150), 55),
    ]
    return {
        'name': 'エッフェル塔',
        'place': 'フランス・パリ',
        'caption': '1889年 パリ万博のために建てられた鉄の塔。夕暮れ、塔に灯がともる。',
        'year': '1889',
        'height': '330 m',
        'time': 'dusk',
        'sun': (-0.95, 0.25, 0.06),
        'sky': {'turbidity': 6, 'rayleigh': 2.6, 'mie': 0.006, 'mieG': 0.86},
        'exposure': 0.55,
        'fog': {'color': '#c9a88f', 'density': 0.00022},
        'glow': 0.9,
        'focus': [(0, 0, 120), (0, 0, 280)],
        'water': [{'center': (0, 255, -4.5), 'size': [6800, 170], 'color': '#3c4d5c'},
                  {'center': (0, 470, 3.6), 'size': [76, 176], 'color': '#4b6270'}],
        'sparkle': [(0, 0, 150)],
        'path': [{'p': p, 'l': l, 'v': v} for p, l, v in keys],
        'clouds': {'height': 1400, 'count': 40},
        'ao_rays': 12,
        'music': 'finale',
    }


THUMB = dict(cam_pos=(-420, 380, 70), cam_target=(0, 0, 150), sun_dir=(-0.9, 0.3, 0.12),
             sky_top='#6b7fb0', sky_bot='#f2b987', sun_col='#ffc080', sun_strength=3.0, lens=30)
