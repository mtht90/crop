"""コロッセオ(イタリア・ローマ)— 夕方の黄金色の光

楕円形 189m×156m、高さ 48m。外壁は 80 のアーチが 3 層(トスカナ式・イオニア式・コリント式の
半円柱つき)、その上に小窓の並ぶアティック(最上層)。
いまの姿どおり、北側は外壁が残り、南側は外壁が崩れて内側の環が露わになっている。
中の床は失われ、地下(ヒポゲウム)の壁の迷路が見える。
"""

import math
import random

from mathutils import Matrix, Vector

import lib
from lib import Builder, hexcol, jitter, scale, fbm

TRAV = hexcol('#e2d3b3')       # トラバーチン(石灰華)
TRAV_D = hexcol('#c2ae8a')
BRICK = hexcol('#9a6b4f')
TUFA = hexcol('#8c8274')
A, B = 94.0, 78.0              # 外周の半径(長軸・短軸)
LV = [0.0, 10.5, 22.0, 33.0, 48.0]


def ell(t, off=0.0):
    """楕円の上の点(角度 t)。off だけ内側にずらす"""
    x, y = A * math.cos(t), B * math.sin(t)
    n = Vector((math.cos(t) / A, math.sin(t) / B)).normalized()
    return Vector((x - n.x * off, y - n.y * off))


# 周を 80 等分(弧の長さで)
def _bays(n=80):
    ts = [2 * math.pi * i / 4000 for i in range(4001)]
    acc = [0.0]
    for i in range(1, len(ts)):
        acc.append(acc[-1] + (ell(ts[i]) - ell(ts[i - 1])).length)
    total = acc[-1]
    out = []
    j = 0
    for k in range(n + 1):
        s = total * k / n
        while j < len(acc) - 2 and acc[j + 1] < s:
            j += 1
        out.append(ts[j])
    out[-1] = out[0] + 2 * math.pi
    return out


BAYS = _bays()


def intact_outer(t):
    """外壁が残っているか(北側)。両端は斜めの控え壁で終わる"""
    s = math.sin(t)
    return s > -0.15 and not (math.cos(t) > 0.96)


def ring_height(t, ring):
    """内側の環の、崩れたあとの高さ"""
    if ring == 0:
        return LV[4] if intact_outer(t) else 0.0
    n = fbm(math.cos(t) * 3, math.sin(t) * 3, 3, seed=ring * 2.0)
    if ring == 1:
        return LV[4] - 4 if intact_outer(t) else 26 + 10 * n
    return 31 + 5 * n


def bay_frame(p0, p1):
    mid = (p0 + p1) / 2
    d = p1 - p0
    L = d.length
    ang = math.atan2(d.y, d.x)
    # ローカル +Y を外向きにする(楕円の外向き = 進行方向の右手)
    M = Matrix.Translation((mid.x, mid.y, 0)) @ Matrix.Rotation(ang + math.pi, 4, 'Z')
    return M, L


def arcade_ring(b, off, levels, rng, keep, depth=2.4, half_cols=True, attic=False, top_fn=None):
    for i in range(80):
        t0, t1 = BAYS[i], BAYS[i + 1]
        tm = (t0 + t1) / 2
        if not keep(tm):
            continue
        p0, p1 = ell(t0, off), ell(t1, off)
        M, L = bay_frame(p0, p1)
        top = top_fn(tm) if top_fn else LV[levels]
        col = jitter(lib.mix(TRAV, TRAV_D, rng.random() * 0.4), 0.05, rng)
        for lv in range(levels):
            z0, z1 = LV[lv], LV[lv + 1]
            if z0 >= top - 0.5:
                break
            if z1 > top:
                # 崩れた上端:アーチの代わりに壁だけ
                Ml = Matrix.Translation((0, 0, z0))
                b.box(M @ Matrix.Translation((0, -depth / 2, (top - z0) / 2 + z0)), L, depth, top - z0, 'stone',
                      jitter(lib.mix(col, BRICK, 0.35), 0.08, rng))
                break
            h = z1 - z0
            Ml = M @ Matrix.Translation((0, 0, z0))
            aw = L * 0.6
            b.arch_panel(Ml, L, h, aw, h * 0.52, h * 0.52 + aw / 2, depth, 'stone', col, back=False, seg=10)
            # 底面(通路の床)
            b.poly([(M @ Vector((-L / 2, 0, z0 + 0.02))), (M @ Vector((L / 2, 0, z0 + 0.02))),
                    (M @ Vector((L / 2, -depth, z0 + 0.02))), (M @ Vector((-L / 2, -depth, z0 + 0.02)))][::-1],
                   'stone', scale(col, 0.7))
            # アーチ横の柱の厚み(となりのアーチとのすき間をふさぐ)
            b.poly([M @ Vector((L / 2, 0, z0)), M @ Vector((L / 2, -depth, z0)), M @ Vector((L / 2, -depth, z1)),
                    M @ Vector((L / 2, 0, z1))], 'stone', scale(col, 0.9))
            if half_cols:
                # 半円柱(柱頭の様式は層ごとに太さで表現)
                c0 = M @ Vector((-L / 2, 0.35, 0))
                r = 0.75 - lv * 0.08
                b.cyl((c0.x, c0.y, z0 + 0.9), (c0.x, c0.y, z1 - 1.6), r, r * 0.9, seg=10, mat='stone', col=col)
                b.box(Matrix.Translation((c0.x, c0.y, z0 + 0.45)) @ Matrix.Rotation(math.atan2(*(p1 - p0).yx), 4, 'Z'),
                      r * 2.6, r * 2.6, 0.9, 'stone', col)
                b.box(Matrix.Translation((c0.x, c0.y, z1 - 1.3)) @ Matrix.Rotation(math.atan2(*(p1 - p0).yx), 4, 'Z'),
                      r * 3.0, r * 2.4, 0.9 + lv * 0.25, 'stone', scale(col, 1.05))
                # 各層の上の帯(エンタブラチュア)
                b.box(M @ Matrix.Translation((0, 0.25, z1 - 0.6)), L + 0.05, 1.3, 1.2, 'stone', scale(col, 1.04))
        if attic and top >= LV[4] - 0.1:
            z0, z1 = LV[3], LV[4]
            b.box(M @ Matrix.Translation((0, -depth / 2, (z0 + z1) / 2)), L, depth, z1 - z0, 'stone', col)
            # 付け柱と小窓(1 つおき)、上の持ち送り
            c0 = M @ Vector((-L / 2, 0.25, 0))
            b.box(Matrix.Translation((c0.x, c0.y, (z0 + z1) / 2)) @ Matrix.Rotation(math.atan2(*(p1 - p0).yx), 4, 'Z'),
                  1.1, 0.5, z1 - z0, 'stone', scale(col, 1.05))
            if i % 2 == 0:
                b.box(M @ Matrix.Translation((0, 0.02, z0 + 5.5)), 2.0, 0.2, 2.6, 'stone', hexcol('#2a2420'))
            for k in range(3):
                b.box(M @ Matrix.Translation(((k - 1) * L / 3, 0.35, z1 - 3.2)), 0.6, 0.9, 0.8, 'stone', col)
            b.box(M @ Matrix.Translation((0, 0.15, z1 - 0.5)), L + 0.05, 1.0, 1.0, 'stone', scale(col, 1.05))


def build_colosseum(rng):
    b = Builder('colosseum', ao=True, ao_dist=14)
    # 外壁(北側だけ残る)
    arcade_ring(b, 0.0, 3, rng, intact_outer, attic=True, top_fn=lambda t: LV[4])
    # 外壁の両端の控え壁(19 世紀に補強された斜めのレンガの壁)
    for t in (BAYS[0], ):
        pass
    for sgn in (-1, 1):
        # 残っている範囲の端を探す
        ends = []
        for i in range(80):
            tm = (BAYS[i] + BAYS[i + 1]) / 2
            tn = (BAYS[(i + 1) % 80] + BAYS[(i + 2) % 80]) / 2
            if intact_outer(tm) and not intact_outer(tn):
                ends.append(BAYS[i + 1])
            if not intact_outer(tm) and intact_outer(tn):
                ends.append(BAYS[i + 1])
        for t in ends:
            p0 = ell(t, -1.0)
            p1 = ell(t, 12.0)
            d = (p1 - p0)
            M = Matrix.Translation(((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, 0)) @ Matrix.Rotation(math.atan2(d.y, d.x), 4, 'Z')
            b.prism([(-6.5, -2.4), (6.5, -2.4), (6.5, 2.4), (-6.5, 2.4)], 0, 44, 'stone', BRICK, M=M)
            b.prism([(-6.5, -2.4), (6.5, -2.4), (6.5, 2.4), (-6.5, 2.4)], 44, 47, 'stone', scale(BRICK, 0.9), M=M)
        break
    # 2 番目の環(南側では外に出ている)
    arcade_ring(b, 6.0, 3, rng, lambda t: True, depth=2.0, half_cols=False,
                top_fn=lambda t: ring_height(t, 1))
    # 3 番目の環(内側の壁)
    arcade_ring(b, 12.0, 3, rng, lambda t: True, depth=2.0, half_cols=False, top_fn=lambda t: ring_height(t, 2))
    # 通路の天井(各層の床)
    for i in range(80):
        t0, t1 = BAYS[i], BAYS[i + 1]
        tm = (t0 + t1) / 2
        for lv in (1, 2):
            z = LV[lv]
            o0 = 0.0 if intact_outer(tm) else 6.0
            if z < ring_height(tm, 1):
                q = [ell(t0, o0 + 2.4), ell(t1, o0 + 2.4), ell(t1, 12.0), ell(t0, 12.0)]
                pts = [(p.x, p.y, z) for p in q]
                b.poly(pts[::-1], 'stone', jitter(lib.mix(TUFA, BRICK, 0.4), 0.08, rng))
                b.poly([(p.x, p.y, z - 0.9) for p in q], 'stone', scale(TUFA, 0.7))
    # 観客席(崩れた段々)。内側の壁(高さ約 30m)から闘技場の縁(高さ 4m)まで
    tiers = 26
    for i in range(80):
        t0, t1 = BAYS[i], BAYS[i + 1]
        tm = (t0 + t1) / 2
        top = min(ring_height(tm, 2), 30.0)
        for k in range(tiers):
            f0, f1 = k / tiers, (k + 1) / tiers
            off0 = 14.0 + f0 * 32.0
            off1 = 14.0 + f1 * 32.0
            z = top - (top - 4.5) * f0
            z1 = top - (top - 4.5) * f1
            # 崩れ:ところどころ段が抜けて下の構造(レンガのヴォールト)が見える
            ruin = fbm(math.cos(tm) * 4 + k * 0.3, math.sin(tm) * 4, 2, seed=5)
            c = jitter(lib.mix(TRAV, BRICK, 0.5 + 0.5 * ruin), 0.1, rng)
            a0, a1 = ell(t0, off0), ell(t1, off0)
            b0, b1 = ell(t0, off1), ell(t1, off1)
            # 踏み面と蹴上げ
            b.poly([(a1.x, a1.y, z), (a0.x, a0.y, z), (b0.x, b0.y, z), (b1.x, b1.y, z)], 'stone', c)
            b.poly([(b1.x, b1.y, z), (b0.x, b0.y, z), (b0.x, b0.y, z1), (b1.x, b1.y, z1)], 'stone', scale(c, 0.8))
            # 放射状の通路の壁(ところどころ)
            if i % 4 == 0 and k % 6 == 0 and ruin > 0:
                b.beam((a0.x, a0.y, z), (b0.x, b0.y, z1), 1.2, 2.5, 'stone', BRICK)
    # 闘技場の縁(ポディウム)の壁
    for i in range(80):
        t0, t1 = BAYS[i], BAYS[i + 1]
        a0, a1 = ell(t0, 46.0), ell(t1, 46.0)
        b.poly([(a1.x, a1.y, -6), (a0.x, a0.y, -6), (a0.x, a0.y, 4.5), (a1.x, a1.y, 4.5)], 'stone', jitter(BRICK, 0.08, rng))
    # 地下(ヒポゲウム)
    hy = Builder('hypogeum', ao=True, ao_dist=6)
    ia, ib = A - 46, B - 46
    hy.aabox(-ia, -ib, -6.5, ia, ib, -6.0, 'stone', hexcol('#6f6559'))
    for k in range(-7, 8):
        y = k * 3.3
        xm = ia * math.sqrt(max(0, 1 - (y / ib) ** 2)) - 1.5
        if xm < 3:
            continue
        hy.aabox(-xm, y - 0.45, -6, xm, y + 0.45, -0.5 - rng.random() * 2.5, 'stone', jitter(BRICK, 0.1, rng))
        for j in range(int(xm / 4)):
            x = -xm + 2 + j * 8 + rng.random()
            hy.aabox(x, y, -6, x + 0.8, y + 3.3, -1.5 - rng.random() * 2, 'stone', jitter(TUFA, 0.1, rng))
    # 東の端に復元された木の床
    hy.aabox(20, -ib + 2, -0.6, ia - 1, ib - 2, -0.2, 'stone', hexcol('#7a5a3e'))
    return [b, hy]


def H(x, y):
    """ローマの地面。南西にパラティーノの丘"""
    d = math.hypot((x + 480) / 300, (y + 430) / 240)
    hill = 36 / (1 + math.exp((d - 1) * 4))
    if (x / (A + 12)) ** 2 + (y / (B + 12)) ** 2 < 1:
        inside = (x / (A - 46)) ** 2 + (y / (B - 46)) ** 2 < 1
        return -7.0 if inside else 0.0
    return hill + 2 * fbm(x / 200, y / 200, 2) + max(0, (x - 400) * 0.02)


def build_city(rng):
    city = Builder('rome', ao=False)
    near = Builder('rome_monuments', ao=True, ao_dist=10)
    walls = ['#d9a560', '#c98d4e', '#e2b77a', '#b97a45', '#e6c89a', '#d4935a', '#c4744a', '#eadbb8']
    roofs = ['#a8553a', '#b4623f', '#9a4a33', '#8e4a37']

    def blocked(x, y):
        if (x / 290) ** 2 + (y / 250) ** 2 < 1:
            return True
        if math.hypot((x + 480) / 330, (y + 430) / 270) < 1:
            return True  # パラティーノ
        if -900 < x < -150 and -160 < y < 170 and y > -0.35 * (x + 150) - 160:
            return True  # フォロ・ロマーノ
        if -1000 < x < -480 and -900 < y < -620:
            return True  # チルコ・マッシモ
        return False

    gx, gy = 70.0, 64.0
    for j in range(-40, 41):
        for i in range(-40, 41):
            x0 = i * gx + 8 + rng.random() * 6
            y0 = j * gy + 8 + rng.random() * 6
            x1 = x0 + gx - 18
            y1 = y0 + gy - 18
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            dd = math.hypot(cx, cy)
            if dd > 2700 or blocked(cx, cy) or blocked(x0, y0) or blocked(x1, y1):
                continue
            if dd < 1100:
                lib.city_block_buildings(city, x0, y0, x1, y1, rng, 12, 22, walls, roofs, ground=H, roof='hip',
                                         lot=(10, 20))
            else:
                h = 14 + rng.random() * 8
                z = H(cx, cy)
                city.aabox(x0, y0, z - 3, x1, y1, z + h, 'plaster', jitter(hexcol(rng.choice(walls)), 0.06, rng))
                city.aabox(x0 + 3, y0 + 3, z + h, x1 - 3, y1 - 3, z + h + 3, 'roof', jitter(hexcol(rng.choice(roofs)), 0.06, rng))
    # コンスタンティヌスの凱旋門
    ax, ay = -40, -160
    st = hexcol('#ddd0b4')
    z = H(ax, ay)
    near.aabox(ax - 12.9, ay - 3.7, z, ax + 12.9, ay + 3.7, z + 21, 'stone', st)
    for sgn in (-1, 1):
        M = Matrix.Translation((ax, ay + sgn * 3.72, z)) @ Matrix.Rotation(0 if sgn > 0 else math.pi, 4, 'Z')
        near.arch_panel(M, 25.8, 21, 6.5, 8.0, 11.5, 7.4, 'stone', st, back=False, seg=10)
        for u in (-9.5, 9.5):
            near.arch_panel(M @ Matrix.Translation((u, 0, 0)), 6.0, 10, 3.4, 5.0, 6.8, 0.6, 'stone', st, back=True, seg=8)
        for u in (-11, -7.4, 7.4, 11):
            c = M @ Vector((u, 0.6, 0))
            near.cyl((c.x, c.y, z + 3), (c.x, c.y, z + 14), 0.55, seg=10, mat='marble', col=hexcol('#c9b9a0'))
    near.aabox(ax - 13.2, ay - 4, z + 21, ax + 13.2, ay + 4, z + 22, 'stone', scale(st, 0.95))
    # フォロの柱の列(神殿の跡)
    for (fx, fy, n, sp, hh) in ((-260, 40, 8, 4.0, 15), (-330, -10, 6, 3.2, 12), (-420, 70, 3, 4.5, 14.2), (-500, 0, 10, 3.0, 10)):
        z = H(fx, fy)
        near.aabox(fx - 4, fy - 4, z - 1, fx + n * sp + 2, fy + 6, z + 3, 'stone', hexcol('#c9b99c'))
        for k in range(n):
            if rng.random() < 0.25:
                continue
            near.cyl((fx + k * sp, fy, z + 3), (fx + k * sp, fy, z + 3 + hh), 0.7, 0.62, seg=12, mat='marble',
                     col=jitter(hexcol('#ddd2bc'), 0.05, rng))
            if k < n - 1:
                near.aabox(fx + k * sp - 0.8, fy - 0.9, z + 3 + hh, fx + (k + 1) * sp + 0.8, fy + 0.9, z + 4.5 + hh,
                           'stone', hexcol('#d0c4aa'))
    # パラティーノの宮殿の廃墟(レンガのアーチの壁)
    for k in range(26):
        x = -380 - rng.random() * 300
        y = -330 - rng.random() * 250
        z = H(x, y)
        a = rng.random() * math.pi
        M = Matrix.Translation((x, y, z - 2)) @ Matrix.Rotation(a, 4, 'Z')
        L = 20 + rng.random() * 30
        hh = 8 + rng.random() * 14
        near.arch_panel(M, L, hh, L * 0.5, hh * 0.4, hh * 0.75, 3, 'stone', jitter(BRICK, 0.1, rng), back=False, seg=8)
    # 木(カサマツと糸杉)
    for k in range(3500):
        x = -1500 + rng.random() * 3000
        y = -1500 + rng.random() * 3000
        if (x / 115) ** 2 + (y / 98) ** 2 < 1:
            continue
        on_hill = math.hypot((x + 480) / 330, (y + 430) / 270) < 1
        forum = -900 < x < -150 and -160 < y < 170
        if not (on_hill or forum or rng.random() < 0.18):
            continue
        z = H(x, y)
        if rng.random() < 0.7:
            lib.add_tree('umbrella', x, y, z, 14 + rng.random() * 8, jitter(hexcol('#3a5a2c'), 0.12, rng))
        else:
            lib.add_tree('cypress', x, y, z, 12 + rng.random() * 6, jitter(hexcol('#24402a'), 0.1, rng))
    return city, near


def build():
    rng = random.Random(80)
    random.seed(80)
    parts = build_colosseum(rng)
    city, near = build_city(rng)

    def col(x, y, z, s):
        if (x / 290) ** 2 + (y / 250) ** 2 < 1:
            return jitter(hexcol('#9c9384'), 0.05)
        if math.hypot((x + 480) / 330, (y + 430) / 270) < 1:
            return jitter(lib.mix(hexcol('#5c6e35'), hexcol('#8a7a52'), 0.5 + 0.5 * fbm(x / 60, y / 60, 2)), 0.08)
        if -900 < x < -150 and -160 < y < 170:
            return jitter(lib.mix(hexcol('#a99a7a'), hexcol('#6f7a45'), 0.5 + 0.5 * fbm(x / 40, y / 40, 2)), 0.08)
        return jitter(hexcol('#6c6660'), 0.06)

    ground = lib.terrain('rome_ground', -2800, -2800, 2800, 2800, 260, 260, H, col, skirt=20)
    for p in parts + [city, near, ground]:
        p.build()
    keys = [
        ((700, 520, 72), (0, 0, 30), 45),
        ((270, 235, 42), (0, 60, 26), 32),
        ((118, 128, 28), (-40, 92, 24), 24),
        ((0, 110, 30), (-90, 62, 26), 22),
        ((-100, 74, 42), (-118, -10, 30), 22),
        ((-122, -18, 62), (0, 0, 0), 22),
        ((-46, -10, 34), (40, 0, -4), 20),
        ((28, 4, 16), (90, 0, 8), 18),
        ((78, -44, 52), (40, -220, 20), 20),
        ((10, -210, 62), (-120, -380, 10), 26),
        ((-260, -420, 92), (-600, -200, 20), 35),
        ((-660, -150, 125), (-1300, 120, 40), 45),
    ]
    return {
        'name': 'コロッセオ',
        'place': 'イタリア・ローマ',
        'caption': '5万人が熱狂した古代ローマの円形闘技場。崩れてなお、夕陽に輝く。',
        'year': '80',
        'height': '48 m',
        'time': 'golden',
        'sun': (-0.75, -0.45, 0.22),
        'sky': {'turbidity': 8, 'rayleigh': 2.0, 'mie': 0.008, 'mieG': 0.85},
        'exposure': 0.45,
        'fog': {'color': '#e0bf98', 'density': 0.0003},
        'glow': 0.0,
        'focus': [(0, 0, 25)],
        'water': [],
        'path': [{'p': p, 'l': l, 'v': v} for p, l, v in keys],
        'clouds': {'height': 2400, 'count': 26, 'spread': 9000, 'center': (0, 0), 'scale': 700},
        'ao_rays': 12,
        'music': 'journey',
    }


THUMB = dict(cam_pos=(260, 300, 70), cam_target=(-10, 0, 18), sun_dir=(-0.75, -0.45, 0.22),
             sun_col='#ffcf98', sun_strength=3.2, lens=34)
