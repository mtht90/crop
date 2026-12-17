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
                                         lot=(10, 20), detail=dd < 600)
            else:
                h = lib.floors_h(14 + rng.random() * 8)
                z = H(cx, cy)
                lib.facade_box(city, x0, y0, z - 3, x1, y1, z + h, jitter(hexcol(rng.choice(walls)), 0.06, rng), base=z)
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


def build_piazza(rng):
    """コロッセオ広場:道路・トラバーチンの敷石の帯・ウェヌスとローマの神殿の基壇・メタ・スダンス・街灯・公園"""
    b = Builder('rome_piazza', ao=True, ao_dist=8)
    ASPH = hexcol('#4a4847')
    SAMP = hexcol('#5d5650')    # サンピエトリーニ(黒っぽい石畳)
    TRV = hexcol('#d8ccb2')

    def strip(p0, p1, w, col, up=0.08, dash=0.0):
        L = math.dist(p0, p1)
        ux, uy = (p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L
        nx, ny = -uy, ux
        n = max(1, int(L / 15))
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            if dash and i % 2:
                continue
            a = (p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0)
            c = (p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1)
            za, zc = H(*a) + up, H(*c) + up
            b.poly([(a[0] - nx * w / 2, a[1] - ny * w / 2, za), (c[0] - nx * w / 2, c[1] - ny * w / 2, zc),
                    (c[0] + nx * w / 2, c[1] + ny * w / 2, zc), (a[0] + nx * w / 2, a[1] + ny * w / 2, za)], 'plaster', col)

    # 道路(フォーリ・インペリアーリ通り、ラビカーナ通り、サン・グレゴリオ通り)と白線
    roads = [((-150, 150), (-700, 470), 30), ((180, 160), (900, 120), 18), ((-120, -200), (-330, -700), 22),
             ((60, -230), (420, -520), 14)]
    for p0, p1, w in roads:
        strip(p0, p1, w, jitter(ASPH, 0.03, rng))
        for k in (-1, 1):
            off = w / 4 * k
            L = math.dist(p0, p1)
            nx, ny = -(p1[1] - p0[1]) / L * off, (p1[0] - p0[0]) / L * off
            strip((p0[0] + nx, p0[1] + ny), (p1[0] + nx, p1[1] + ny), 0.18, hexcol('#e8e4d8'), up=0.1, dash=True)
    # コロッセオを囲む広場:外は石畳、壁ぎわに古代のトラバーチンの敷石の帯
    seg = 96
    for i in range(seg):
        a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
        for (r0, r1, col, up) in ((1.0, 1.17, TRV, 0.06), (1.17, 1.75, SAMP, 0.04)):
            pts = []
            for (aa, rr) in ((a0, r0), (a1, r0), (a1, r1), (a0, r1)):
                x = math.cos(aa) * (A + 2) * rr
                y = math.sin(aa) * (B + 2) * rr
                pts.append((x, y, H(x, y) + up))
            b.poly(pts, 'plaster', jitter(col, 0.04, rng))
        # 敷石の目地(放射状の筋)
        if i % 2 == 0:
            x0, y0 = math.cos(a0) * (A + 2), math.sin(a0) * (B + 2)
            x1, y1 = math.cos(a0) * (A + 2) * 1.17, math.sin(a0) * (B + 2) * 1.17
            b.beam((x0, y0, H(x0, y0) + 0.08), (x1, y1, H(x1, y1) + 0.08), 0.12, 0.02, 'plaster', scale(TRV, 0.8))
    # 古代の境界石(トラバーチンの柱石が壁を囲む)
    for i in range(80):
        aa = 2 * math.pi * i / 80
        x, y = math.cos(aa) * (A + 2) * 1.16, math.sin(aa) * (B + 2) * 1.16
        z = H(x, y)
        b.aabox(x - 0.4, y - 0.4, z, x + 0.4, y + 0.4, z + 1.6 if i % 5 else 0.6, 'stone', jitter(TRV, 0.06, rng))
    # 街灯(広場の外周)
    for i in range(36):
        aa = 2 * math.pi * i / 36
        x, y = math.cos(aa) * (A + 2) * 1.74, math.sin(aa) * (B + 2) * 1.74
        z = H(x, y)
        b.cyl((x, y, z), (x, y, z + 7.5), 0.13, 0.08, seg=6, mat='iron', col=hexcol('#2b2b2a'))
        b.cyl((x, y, z + 7.5), (x, y, z + 8.1), 0.32, 0.22, seg=6, mat='glow_lamp', col=hexcol('#fff1c8'))
    # ウェヌスとローマの神殿(コロッセオの西、フォロとの間の大きな基壇)
    tx0, ty0, tx1, ty1 = -262, -40, -146, 66
    z = H(-200, 10)
    b.aabox(tx0, ty0, z - 2, tx1, ty1, z + 5.5, 'stone', hexcol('#bfb39a'))
    b.aabox(tx0 + 4, ty0 + 4, z + 5.5, tx1 - 4, ty1 - 4, z + 5.8, 'plaster', hexcol('#6f7a48'))  # 上は芝生
    for k in range(6):  # 東側の階段
        b.aabox(tx1 - 0.1, ty0 + 20, z + k * 0.9 - 2, tx1 + 5.5 - k * 0.9, ty1 - 20, z + (k + 1) * 0.9 - 2, 'stone', hexcol('#cfc4ab'))
    # 柱の列(灰色の花崗岩の柱の切り株と、復元された数本)
    for i in range(20):
        for side in (ty0 + 10, ty1 - 10):
            x = tx0 + 10 + i * (tx1 - tx0 - 20) / 19
            h = 1.2 + rng.random() * 1.5 if rng.random() < 0.8 else 9 + rng.random() * 3
            b.cyl((x, side, z + 5.8), (x, side, z + 5.8 + h), 0.9, 0.85, seg=12, mat='marble', col=jitter(hexcol('#9a958c'), 0.05, rng))
    # 背中合わせの 2 つの後陣(半円のくぼみをもつレンガの壁)
    for sgn in (-1, 1):
        cx_, cy_ = -204 + sgn * 4, 13
        for i in range(12):
            a0 = math.pi / 2 + sgn * (-math.pi / 2) + (i / 12) * math.pi * sgn
            a1 = math.pi / 2 + sgn * (-math.pi / 2) + ((i + 1) / 12) * math.pi * sgn
            p0 = (cx_ + sgn * math.sin(a0 - math.pi / 2) * 0 + math.cos(a0) * 0 + sgn * 9 * math.sin(i / 12 * math.pi), cy_ - 9 * math.cos(i / 12 * math.pi))
            p1 = (cx_ + sgn * 9 * math.sin((i + 1) / 12 * math.pi), cy_ - 9 * math.cos((i + 1) / 12 * math.pi))
            b.beam((p0[0], p0[1], z + 5.8), (p1[0], p1[1], z + 5.8), 2.2, 2.2, 'stone', hexcol('#a0583c'), caps=True)
            b.beam((p0[0], p0[1], z + 5.8), (p0[0], p0[1], z + 22), 2.0, 2.0, 'stone', jitter(hexcol('#a0583c'), 0.06, rng), caps=True)
    # メタ・スダンス(古代の噴水の土台、円形)
    mx, my = -60, -150
    zz = H(mx, my)
    b.lathe([(9, 0), (9, 0.5), (8.2, 0.5), (8.2, 0.8)], (mx, my, zz), seg=32, mat='stone', col=hexcol('#b9ad95'))
    b.cyl((mx, my, zz), (mx, my, zz + 2.2), 2.6, 2.2, seg=16, mat='stone', col=hexcol('#9a6046'))
    # コッレ・オッピオの公園(北東)の木
    for i in range(260):
        x = 150 + rng.random() * 380
        y = 140 + rng.random() * 300
        if x < 220 and y < 200:
            continue
        kind = 'umbrella' if rng.random() < 0.5 else ('cypress' if rng.random() < 0.3 else 'round')
        lib.add_tree(kind, x, y, H(x, y), (14 if kind == 'umbrella' else 10) + rng.random() * 6,
                     jitter(hexcol('#3a5a2c') if kind != 'round' else hexcol('#55703a'), 0.12, rng))
    return b


def build():
    rng = random.Random(80)
    random.seed(80)
    # ローマ:緑や茶のよろい戸、ところどころの小さなバルコニー
    lib.FACADE.update(gf=4.4, fl=3.5, bay=3.6, sill=1.0, ww=1.15, wh=2.0, shut=1, shutCol='#55603c', balc=2,
                      shop=1, lit=0.4, ribbon=0, pediment=1)
    parts = build_colosseum(rng)
    city, near = build_city(rng)
    piazza = build_piazza(rng)

    def col(x, y, z, s):
        if 140 < x < 540 and 130 < y < 450:
            return jitter(lib.mix(hexcol('#5d6f37'), hexcol('#7a7a4a'), 0.5 + 0.5 * fbm(x / 40, y / 40, 2)), 0.08)
        if (x / 290) ** 2 + (y / 250) ** 2 < 1:
            return jitter(lib.mix(hexcol('#8f877a'), hexcol('#a59c8a'), 0.5 + 0.5 * fbm(x / 30, y / 30, 2)), 0.05)
        if math.hypot((x + 480) / 330, (y + 430) / 270) < 1:
            return jitter(lib.mix(hexcol('#5c6e35'), hexcol('#8a7a52'), 0.5 + 0.5 * fbm(x / 60, y / 60, 2)), 0.08)
        if -900 < x < -150 and -160 < y < 170:
            return jitter(lib.mix(hexcol('#a99a7a'), hexcol('#6f7a45'), 0.5 + 0.5 * fbm(x / 40, y / 40, 2)), 0.08)
        return jitter(hexcol('#6c6660'), 0.06)

    ground = lib.terrain('rome_ground', -2800, -2800, 2800, 2800, 260, 260, H, col, skirt=20)
    for p in parts + [city, near, ground, piazza]:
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
