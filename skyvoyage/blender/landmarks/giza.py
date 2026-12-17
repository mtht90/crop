"""ギザの三大ピラミッドとスフィンクス(エジプト)— 午後、砂漠の金色の光

クフ王のピラミッド:底辺 230m、いまの高さ 139m(頂上は欠けて平ら)。
カフラー王:底辺 215m、高さ 136m、上の方に化粧石が残る。メンカウラー王:底辺 103m、高さ 65m。
ピラミッドは 1.4m ほどの段(石積みの層)を 1 段ずつ積み、石ごとに色を散らしてある。
クフ王を原点に、カフラーは南西、スフィンクスは東を向いて南東に座る。
"""

import math
import random

from mathutils import Matrix, Vector

import lib
from lib import Builder, hexcol, jitter, scale, fbm

LIME = hexcol('#c9a978')
LIME2 = hexcol('#b89464')
CASING = hexcol('#c9b088')
SAND = hexcol('#d2ad74')


def stepped_pyramid(b, cx, cy, z0, half, height, step, rng, col=LIME, casing_from=1.1, top_cut=0.0, block=2.6):
    """石積みの段をひとつずつ。casing_from(0〜1)より上は化粧石の平らな斜面"""
    n = int(height / step)
    slope = half / height
    for k in range(n):
        za = z0 + k * step
        zb = za + step
        if (zb - z0) > height - top_cut:
            break
        frac = (za - z0) / height
        if frac >= casing_from:
            break
        ha = half - (za - z0) * slope            # この段の外周
        hb = half - (zb - z0) * slope            # 次の段の外周
        # 欠けた石(外周が少し内側にずれる)
        for side in range(4):
            R = Matrix.Rotation(math.pi / 2 * side, 3, 'Z')
            nb = max(2, int(2 * ha / block))
            for i in range(nb):
                u0 = -ha + 2 * ha * i / nb
                u1 = -ha + 2 * ha * (i + 1) / nb
                er = rng.random()
                inset = 0.0 if er > 0.18 else rng.random() * 0.9
                c = jitter(lib.mix(col, LIME2, rng.random() * 0.6), 0.1, rng)
                # 正面(蹴上げ)
                p = [R @ Vector((u0, -ha + inset, za)), R @ Vector((u1, -ha + inset, za)),
                     R @ Vector((u1, -ha + inset, zb)), R @ Vector((u0, -ha + inset, zb))]
                b.poly([(cx + q.x, cy + q.y, q.z) for q in p], 'stone', c)
                # 上面(踏み面):次の段の外周まで
                t0 = max(-hb, min(hb, u0))
                t1 = max(-hb, min(hb, u1))
                p = [R @ Vector((u0, -ha + inset, zb)), R @ Vector((u1, -ha + inset, zb)),
                     R @ Vector((t1, -hb, zb)), R @ Vector((t0, -hb, zb))]
                b.poly([(cx + q.x, cy + q.y, q.z) for q in p], 'stone', scale(c, 1.06))
                if inset > 0:
                    # 欠けた石の側面
                    pass
    # 上の化粧石の部分(なめらかな四角錐)
    ztop = z0 + height - top_cut
    if casing_from < 1.0:
        zc = z0 + height * casing_from
        hc = half - (zc - z0) * slope
        ht = half - (ztop - z0) * slope
        for side in range(4):
            R = Matrix.Rotation(math.pi / 2 * side, 3, 'Z')
            p = [R @ Vector((-hc, -hc, zc)), R @ Vector((hc, -hc, zc)), R @ Vector((ht, -ht, ztop)), R @ Vector((-ht, -ht, ztop))]
            # 細かく分けて色むら
            nn = 10
            for j in range(nn):
                a0, a1 = j / nn, (j + 1) / nn
                q0 = p[0].lerp(p[3], a0)
                q1 = p[1].lerp(p[2], a0)
                q2 = p[1].lerp(p[2], a1)
                q3 = p[0].lerp(p[3], a1)
                b.poly([(cx + q.x, cy + q.y, q.z) for q in (q0, q1, q2, q3)], 'stone', jitter(CASING, 0.06, rng))
    # 頂上の平らな面
    k = int((height - top_cut) / step) if casing_from >= 1.0 else None
    zt = z0 + (k * step if k is not None else height - top_cut)
    ht = half - (zt - z0) * slope
    if ht > 0.2:
        b.poly([(cx - ht, cy - ht, zt), (cx + ht, cy - ht, zt), (cx + ht, cy + ht, zt), (cx - ht, cy + ht, zt)], 'stone', LIME)
        # 頂上の残った石
        for i in range(6):
            x = cx + (rng.random() - 0.5) * ht * 1.4
            y = cy + (rng.random() - 0.5) * ht * 1.4
            b.aabox(x - 0.8, y - 0.6, zt, x + 0.8, y + 0.6, zt + 1.1, 'stone', jitter(LIME, 0.1, rng))
    if ht > 0.2 and casing_from >= 1.0:
        # 測量用のポール(クフ王の頂上にある)
        b.cyl((cx, cy, zt), (cx, cy, zt + 9.5), 0.15, seg=6, mat='iron', col=hexcol('#5a5550'))


def sphinx(b, cx, cy, rng):
    """スフィンクス:長さ 73m、高さ 20m、東(+X)を向く"""
    S = hexcol('#c29a62')
    S2 = hexcol('#a9824f')
    z = -6.0
    # 掘り下げた囲い
    b.aabox(cx - 60, cy - 30, z - 1, cx + 45, cy + 30, z, 'sand', jitter(SAND, 0.05, rng))
    for (x0, y0, x1, y1) in ((cx - 62, cy - 32, cx - 58, cy + 32), (cx - 62, cy - 32, cx + 45, cy - 28),
                             (cx - 62, cy + 28, cx + 45, cy + 32)):
        b.aabox(x0, y0, z - 1, x1, y1, 0.5, 'stone', S2)
    base = z

    def band(zz):
        """石灰岩の層:柔らかい層はえぐれ、色も少し違う"""
        k = 0.5 + 0.5 * math.sin((zz - base) * 2 * math.pi / 1.45)
        return k

    def colz(zz):
        k = band(zz)
        c = lib.mix(S2, S, 0.35 + 0.65 * k)
        if zz - base > 13.5:  # 首から上は硬い層(色が明るい)
            c = lib.mix(c, hexcol('#cfae7a'), 0.5)
        return jitter(c, 0.04, rng)

    def loft(secs, axis, seg=28, erode=0.0, cap=True):
        """断面(超楕円)をつないだ形。axis='x': 断面は YZ 面、'z': 断面は XY 面。
        secs: (位置, 中心1, 中心2, 半径1, 半径2, 角の丸み e)"""
        verts = []
        for (t, c1, c2, h1, h2, e) in secs:
            for i in range(seg):
                a = 2 * math.pi * i / seg
                ca, sa = math.cos(a), math.sin(a)
                u = math.copysign(abs(ca) ** (2 / e), ca)
                v = math.copysign(abs(sa) ** (2 / e), sa)
                if axis == 'x':
                    zz = c2 + h2 * v
                    k = 1 - erode * band(zz) if zz > base + 0.8 else 1
                    verts.append((cx + t, cy + c1 + h1 * u * k, zz))
                else:
                    k = 1 - erode * band(t)
                    verts.append((cx + c1 + h1 * u * k, cy + c2 + h2 * v * k, t))
        faces = []
        n = len(secs)
        for j in range(n - 1):
            for i in range(seg):
                a0 = j * seg + i
                a1 = j * seg + (i + 1) % seg
                faces.append((a0, a1, a1 + seg, a0 + seg) if axis == 'x' else (a0, a0 + seg, a1 + seg, a1))
        if cap:
            faces.append(tuple(range(seg))[::-1] if axis == 'x' else tuple(range(seg)))
            last = tuple((n - 1) * seg + i for i in range(seg))
            faces.append(last if axis == 'x' else last[::-1])
        cols = [[colz(verts[k][2]) for k in f] for f in faces]
        b.mesh(verts, faces, 'stone', S, smooth=True, colfn=lambda fi, fc: cols[fi])

    # 胴体:後ろの丸い腰から肩へ(頭は東 +X)
    body = [(-51.5, 0, 4.0, 2.5, 4.0, 2.5), (-50, 0, 5.5, 5.0, 5.5, 3), (-47, 0, 6.0, 7.2, 6.0, 4),
            (-42, 0, 6.2, 8.3, 6.2, 4), (-34, 0, 6.3, 8.4, 6.3, 4), (-25, 0, 5.9, 7.8, 5.9, 4),
            (-15, 0, 5.8, 7.6, 5.8, 4), (-6, 0, 6.2, 8.0, 6.2, 4), (1, 0, 6.6, 8.4, 6.6, 4),
            (5, 0, 6.4, 7.8, 6.4, 3.5), (7.5, 0, 5.2, 5.2, 5.2, 3), (8.6, 0, 4.0, 2.2, 3.8, 2.5)]
    loft([(t, c1, z + c2, h1, h2, e) for (t, c1, c2, h1, h2, e) in body], 'x', erode=0.045)
    # 胸から首(縦に積む)
    loft([(z + 9, 2.5, 0, 5.4, 7.6, 3), (z + 11.5, 2.6, 0, 5.0, 6.6, 3), (z + 13.2, 2.4, 0, 4.2, 5.2, 3)], 'z', erode=0.03)
    # 前足:長く前へ伸ばし、先は丸いつま先
    for sy in (-1, 1):
        paw = [(3, sy * 4.6, 1.9, 2.4, 1.9, 4), (12, sy * 4.6, 1.8, 2.3, 1.8, 4), (24, sy * 4.6, 1.7, 2.3, 1.7, 4),
               (29, sy * 4.6, 1.6, 2.4, 1.6, 4), (31, sy * 4.6, 1.4, 2.1, 1.4, 3), (32, sy * 4.6, 1.0, 1.4, 1.0, 2.5)]
        loft([(t, c1, z + c2, h1, h2, e) for (t, c1, c2, h1, h2, e) in paw], 'x', seg=20, erode=0.03)
        # 後ろ足(腰の横にたたんだ足)
        hind = [(-46, sy * 7.9, 2.2, 1.2, 2.2, 3), (-40, sy * 8.4, 2.6, 1.6, 2.6, 4), (-30, sy * 8.4, 2.0, 1.5, 2.0, 4),
                (-26, sy * 8.3, 1.3, 1.3, 1.3, 3)]
        loft([(t, c1, z + c2, h1, h2, e) for (t, c1, c2, h1, h2, e) in hind], 'x', seg=16, erode=0.03)
    # しっぽ(右の腰にまきつく)
    for i in range(10):
        t0, t1 = i / 10, (i + 1) / 10
        a0 = math.pi * 0.9 * t0
        a1 = math.pi * 0.9 * t1
        p0 = (cx - 50 + 9 * math.sin(a0), cy + 8.9, z + 0.6 + 2.0 * math.sin(a0 * 0.5))
        p1 = (cx - 50 + 9 * math.sin(a1), cy + 8.9, z + 0.6 + 2.0 * math.sin(a1 * 0.5))
        b.beam(p0, p1, 0.7, 0.7, 'stone', S2)
    # 頭:ネメス(王の頭巾)は肩に垂れて広がり、上はすぼまる
    hx = 3.2
    loft([(z + 12.0, hx, 0, 3.6, 6.8, 3), (z + 13.5, hx, 0, 3.8, 6.4, 3), (z + 15.5, hx - 0.2, 0, 4.0, 5.6, 3),
          (z + 17.6, hx - 0.4, 0, 3.9, 4.8, 2.6), (z + 19.4, hx - 0.6, 0, 3.4, 3.8, 2.4), (z + 20.3, hx - 0.8, 0, 2.6, 2.7, 2.2),
          (z + 20.7, hx - 0.9, 0, 1.4, 1.5, 2)], 'z', seg=32)
    # 顔(頭巾から前に出る)
    fx = hx + 2.9
    loft([(z + 13.2, fx - 0.4, 0, 1.3, 1.7, 2.5), (z + 14.0, fx, 0, 1.6, 2.4, 2.8), (z + 15.5, fx + 0.1, 0, 1.7, 2.7, 3),
          (z + 17.4, fx + 0.1, 0, 1.6, 2.8, 3), (z + 18.6, fx - 0.1, 0, 1.4, 2.6, 3), (z + 19.2, fx - 0.4, 0, 1.0, 2.2, 2.5)], 'z', seg=28)
    fz = z
    DARK = scale(S2, 0.55)
    # 鼻は欠けて平ら。口・目・頭巾のふちの帯
    b.aabox(cx + fx + 1.55, cy - 0.55, fz + 15.2, cx + fx + 2.0, cy + 0.55, fz + 16.6, 'stone', scale(S2, 0.85))
    b.aabox(cx + fx + 1.62, cy - 1.15, fz + 14.4, cx + fx + 1.78, cy + 1.15, fz + 14.6, 'stone', DARK)
    for sy in (-1, 1):
        b.aabox(cx + fx + 1.6, cy + sy * 1.15 - 0.5, fz + 16.9, cx + fx + 1.74, cy + sy * 1.15 + 0.5, fz + 17.3, 'stone', DARK)
        b.aabox(cx + fx + 1.55, cy + sy * 1.15 - 0.6, fz + 17.5, cx + fx + 1.8, cy + sy * 1.15 + 0.6, fz + 17.75, 'stone', scale(S, 0.9))  # 眉
        # 耳(頭巾の横)
        b.aabox(cx + fx - 0.9, cy + sy * 2.95 - 0.35, fz + 15.6, cx + fx + 0.2, cy + sy * 2.95 + 0.35, fz + 17.4, 'stone', S)
        # 頭巾の前の垂れ(胸の上に下がる)
        b.beam((cx + hx + 2.0, cy + sy * 4.3, fz + 12.0), (cx + hx + 1.4, cy + sy * 3.4, fz + 17.0), 1.4, 0.5, 'stone', S2)
    # 頭巾の筋(横じま)
    for k in range(9):
        zz = fz + 13.0 + k * 0.82
        w = 6.6 - k * 0.32
        b.aabox(cx + hx - 4.1 + k * 0.05, cy - w, zz, cx + hx - 3.8 + k * 0.05, cy + w, zz + 0.25, 'stone', DARK)
    # 胸の前の石碑(トトメス 4 世の夢の碑)
    b.aabox(cx + 8.6, cy - 2.2, z, cx + 9.4, cy + 2.2, z + 3.6, 'stone', scale(S2, 1.1))
    # 前の神殿の遺構
    for i in range(5):
        for j in range(3):
            b.aabox(cx + 48 + i * 6, cy - 20 + j * 14, z, cx + 51 + i * 6, cy - 17 + j * 14, z + 4 + rng.random() * 2,
                    'stone', jitter(S2, 0.08, rng))


def H(x, y):
    """ギザ台地(ピラミッドのある石灰岩の台地)と、まわりの砂丘"""
    plateau = 0.0
    if 330 - 64 < x < 330 + 47 and -420 - 34 < y < -420 + 34:
        return -7.5  # スフィンクスの掘り下げ
    # 台地は東の町に向かって落ちる
    drop = -25 / (1 + math.exp(-(x - 700) / 60))
    dunes = 0.0
    if x < -200 or y < -900:
        k = min(1.0, max(0.0, (-x - 200) / 600) + max(0.0, (-y - 900) / 600))
        dunes = k * (14 * abs(fbm(x / 260, y / 420, 4, seed=3)) * 2 + 8 * fbm(x / 90, y / 140, 2, seed=8))
    return plateau + drop + dunes + 1.5 * fbm(x / 60, y / 60, 2)


def build():
    rng = random.Random(2560)
    random.seed(2560)
    # ギザの町:小さな窓と木のよろい戸、屋上の給水タンク
    lib.FACADE.update(gf=3.4, fl=3.0, bay=3.2, sill=1.0, ww=1.1, wh=1.4, shut=1, shutCol='#6e5a42', balc=2,
                      shop=1, lit=0.3, ribbon=0, pediment=0)
    pyr = Builder('pyramids', ao=True, ao_dist=8)
    # クフ王
    stepped_pyramid(pyr, 0, 0, 0, 115.2, 146.6, 1.45, rng, top_cut=7.6)
    # カフラー王(上に化粧石)
    stepped_pyramid(pyr, -335, -338, 9, 107.5, 136.4, 1.4, rng, col=hexcol('#c2a070'), casing_from=0.78, top_cut=1.5)
    # メンカウラー王
    stepped_pyramid(pyr, -640, -720, 4, 51.7, 65.0, 1.2, rng, col=hexcol('#b99868'), top_cut=1.0)
    # 王妃のピラミッド
    for i in range(3):
        stepped_pyramid(pyr, 160, -60 + i * 58, 0, 24, 30, 1.2, rng, top_cut=4 + rng.random() * 6)
        stepped_pyramid(pyr, -560 - i * 60, -800, 2, 16, 20, 1.0, rng, top_cut=2 + rng.random() * 4)
    sx_b = Builder('sphinx', ao=True, ao_dist=10)
    sphinx(sx_b, 330, -420, rng)
    # 崩れた石・墓(マスタバ)の列
    ruins = Builder('ruins', ao=True, ao_dist=6)
    for gx in range(-8, 8):
        for gy in range(0, 3):
            x = -220 - gy * 36 + rng.random() * 4
            y = -120 + gx * 26
            if rng.random() < 0.3:
                continue
            ruins.aabox(x, y, H(x, y) - 1, x + 26, y + 14, H(x, y) + 3 + rng.random() * 3, 'stone',
                        jitter(hexcol('#bd9f72'), 0.08, rng))
    for gx in range(-4, 4):
        for gy in range(3):
            x = 190 + gy * 30
            y = 140 + gx * 24
            ruins.aabox(x, y, H(x, y) - 1, x + 22, y + 12, H(x, y) + 2.5 + rng.random() * 3, 'stone',
                        jitter(hexcol('#bd9f72'), 0.08, rng))
    for i in range(500):
        a = rng.random() * math.tau
        r = 118 + rng.random() * 25
        x, y = math.cos(a) * r, math.sin(a) * r
        s = 0.8 + rng.random() * 1.6
        ruins.box(Matrix.Translation((x, y, H(x, y) + s * 0.3)) @ Matrix.Rotation(rng.random(), 4, 'Z'), s * 1.5, s, s,
                  'stone', jitter(LIME, 0.12, rng))

    def col(x, y, z, s):
        if x > 760:
            return jitter(hexcol('#b59e80'), 0.05)
        k = 0.5 + 0.5 * fbm(x / 180, y / 180, 3, seed=2)
        c = lib.mix(hexcol('#dcaa62'), hexcol('#c08a4e'), k)
        if s > 0.25:
            c = lib.mix(c, hexcol('#e2bf88'), 0.5)
        if -900 < x < 500 and -900 < y < 300:
            c = lib.mix(c, hexcol('#c4a27a'), 0.35)  # 台地(固い石灰岩の地面)
        return jitter(c, 0.04)

    near = lib.terrain('giza_near', -1500, -1500, 1200, 900, 270, 240, H, col, skirt=20)

    def hfar(x, y):
        if -1480 < x < 1180 and -1480 < y < 880:
            return H(x, y) - 6
        if x > 900:
            return -25
        return H(x, y) + 30 * fbm(x / 2000, y / 2000, 3, seed=1) * min(1, (-x) / 3000 + 0.3)

    def colfar(x, y, z, s):
        if x > 2600:
            return jitter(hexcol('#5c6e3a'), 0.1)  # ナイルの緑
        return col(x, y, z, s)

    far = lib.terrain('giza_far', -16000, -16000, 16000, 16000, 140, 140, hfar, colfar, skirt=100)
    # 東のギザの町(低い建物がびっしり)
    town = Builder('giza_town', ao=False)
    walls = ['#c9b394', '#b8a080', '#d6c3a5', '#a88f70', '#cdb08a', '#e0cfb0', '#9d8b74']
    for gy in range(-2600, 2600, 34):
        for gx in range(900, 3400, 30):
            if rng.random() < 0.25:
                continue
            x = gx + rng.random() * 6
            y = gy + rng.random() * 6
            w = 14 + rng.random() * 12
            d = 14 + rng.random() * 14
            hh = lib.floors_h(6 + rng.random() * (20 if gx < 1400 else 34))
            wc = jitter(hexcol(rng.choice(walls)), 0.05, rng)
            lib.facade_box(town, x, y, -27, x + w, y + d, -25 + hh, wc, base=-25.0)
            if gx < 1600:
                lib.roof_clutter(town, [(x, y), (x + w, y), (x + w, y + d), (x, y + d)], -25 + hh, rng, 'tank', wc)
    for i in range(2500):
        x = 2600 + rng.random() * 3000
        y = -4000 + rng.random() * 8000
        lib.add_tree('palm', x, y, -25, 12 + rng.random() * 6, jitter(hexcol('#4b6a2e'), 0.15, rng))
    for p in (pyr, sx_b, ruins, near, far, town):
        p.build()
    keys = [
        ((-1700, -1300, 45), (-400, -400, 60), 55),
        ((-1050, -930, 60), (-300, -300, 70), 48),
        ((-540, -560, 72), (-330, -330, 90), 38),
        ((-180, -262, 98), (0, 0, 100), 32),
        ((-55, -175, 142), (0, 0, 135), 28),
        ((40, -40, 168), (200, -300, 40), 24),
        ((220, -320, 72), (330, -420, 12), 26),
        ((430, -432, 16), (330, -420, 10), 16),
        ((520, -360, 34), (1500, 0, 30), 24),
        ((1300, -200, 130), (3000, 100, 40), 48),
    ]
    return {
        'name': 'ギザの三大ピラミッド',
        'place': 'エジプト・ギザ',
        'caption': '4500年前に230万個の石で積まれた王の墓。午後の陽に、砂漠が金色に染まる。',
        'year': '紀元前2560年ごろ',
        'height': '139 m',
        'time': 'afternoon',
        'sun': (-0.55, -0.62, 0.42),
        'sky': {'turbidity': 5, 'rayleigh': 1.6, 'mie': 0.009, 'mieG': 0.84},
        'exposure': 0.4,
        'fog': {'color': '#e2c79c', 'density': 0.00016},
        'glow': 0.0,
        'focus': [(0, 0, 70), (-335, -338, 70), (330, -420, 5)],
        'water': [],
        'path': [{'p': p, 'l': l, 'v': v} for p, l, v in keys],
        'clouds': {'height': 3000, 'count': 14, 'spread': 12000, 'center': (0, 0), 'scale': 900},
        'speed': 1.4,
        'ao_rays': 10,
        'music': 'desert',
    }


THUMB = dict(cam_pos=(-1150, -1050, 55), cam_target=(-250, -250, 60), sun_dir=(-0.55, -0.62, 0.42),
             sun_col='#ffd9a8', sun_strength=3.4, lens=45)
