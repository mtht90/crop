"""富士山と新倉山浅間公園の五重塔(日本)— 夜明け、桜の季節

高さは五重塔のある町の標高(約 800m)を 0 とした相対値。山頂の剣ヶ峰は 3776m → 2976m。
五重塔を原点に、富士山の山頂は +Y 方向に 15km。山の形は
  h(r) = A·exp(-r/L) - C(ふもとはゆるく、上ほど急な裾野)
に、放射状の沢(雪の筋になる)と火口を足したもの。
"""

import math
import random

from mathutils import Matrix, Vector, noise

import lib
from lib import Builder, hexcol, jitter, scale, fbm

FX, FY = 0.0, 15000.0          # 山頂の位置
TOP = 2976.0
CRATER_R = 320.0
L = 4000.0
A = (TOP) / (math.exp(-CRATER_R / L) - math.exp(-16000 / L))
C = A * math.exp(-16000 / L)


def fuji_h(x, y):
    dx, dy = x - FX, y - FY
    r = math.hypot(dx, dy)
    th = math.atan2(dy, dx)
    if r < CRATER_R:
        t = r / CRATER_R
        base = TOP - 230 * (1 - t ** 2.2)
        rim = 12 * math.exp(-((t - 0.95) / 0.08) ** 2)
        return base + rim + 15 * noise.noise(Vector((th * 3, r * 0.02, 1)))
    h = A * math.exp(-r / L) - C
    # 放射状の沢:雑音が 0 をまたぐ所が細い V 字の谷、その間が広い尾根になる
    g1, g2, g3 = gullies(r, th)
    k = min(1.0, (r - CRATER_R) / 500) * min(1.0, max(0.0, (13500 - r) / 6000))
    h += (g1 - 0.32) * 70 * k + (g2 - 0.32) * 26 * k + (g3 - 0.32) * 8 * k
    # 宝永山(南東の中腹のこぶ)と宝永火口
    hx, hy = FX + 2600, FY - 2400
    h += 260 * math.exp(-((x - hx) ** 2 + (y - hy) ** 2) / (700 ** 2))
    h -= 120 * math.exp(-((x - hx + 500) ** 2 + (y - hy + 400) ** 2) / (420 ** 2))
    # 側火山の小さな丘(北麓に点々と)
    for (px, py, ph, pr) in CONES:
        h += ph * math.exp(-((x - px) ** 2 + (y - py) ** 2) / (pr * pr))
    # すそ野の起伏と、溶岩のごつごつ
    h += fbm(x / 3000, y / 3000, 3, seed=4.0) * 40 * min(1.0, r / 8000)
    h += fbm(x / 90, y / 90, 2, seed=12.0) * 4 * min(1.0, r / 1500)
    return h


def gullies(r, th):
    """沢の深さ(0 = 谷底、1 = 尾根)を大・中・小の 3 段で"""
    c, s_ = math.cos(th), math.sin(th)
    g1 = abs(noise.noise(Vector((c * 16, s_ * 16, r / 1700))))
    g2 = abs(noise.noise(Vector((c * 48, s_ * 48, r / 700 + 3))))
    g3 = abs(noise.noise(Vector((c * 140, s_ * 140, r / 260 + 9))))
    return min(1.0, g1 * 1.6), min(1.0, g2 * 1.6), min(1.0, g3 * 1.6)


CONES = [(-3200, 9800, 90, 260), (-4100, 8600, 60, 200), (2900, 10400, 70, 230), (-1500, 10900, 50, 160)]

# 河口湖(水面 -6m)
LAKE = (-5200, 6200, 2500, 640)


def lake_k(x, y):
    cx, cy, ax, ay = LAKE
    e = ((x - cx) / ax) ** 4 + ((y - cy) / ay) ** 2
    # 岸辺の入り組み
    e *= 1 + 0.25 * fbm(x / 500, y / 500, 2, seed=21)
    if e >= 1.6:
        return 0.0
    if e <= 1.0:
        return 1.0
    t = (1.6 - e) / 0.6
    return t * t * (3 - 2 * t)


def hills_h(x, y):
    """五重塔のある新倉山と、南側の山並み、町の盆地"""
    z = hills_raw(x, y)
    d = math.hypot(x, y + 5)
    if d < 30:
        z = PAD + (z - PAD) * (d / 30) ** 3
    return z


def hills_raw(x, y):
    # 新倉山:南へ上がる尾根
    ridge = 140 / (1 + math.exp((y + 80) / 110))
    ridge += 300 / (1 + math.exp((y + 900) / 260))
    ridge += 600 / (1 + math.exp((y + 3000) / 700))
    ridge *= 1 + 0.25 * fbm(x / 700, y / 700, 3, seed=2.0)
    base = fbm(x / 1500, y / 1500, 4, seed=8.0) * 25
    return ridge + base + 8


PAD = None  # 五重塔の段の高さ(下で決める)


PAD = hills_raw(0, -5)
OFF = PAD - 62.0


def H(x, y):
    z = max(fuji_h(x, y), hills_h(x, y))
    k = lake_k(x, y)
    if k > 0:
        z = z + (-16 - z) * k
    return z


SNOW = hexcol('#f4f6fa')
SNOW_SH = hexcol('#dfe3ec')
SCREE = hexcol('#5a4640')
SCREE2 = hexcol('#7a5546')
ROCK = hexcol('#4a3e3a')
FOREST = hexcol('#25371f')
FOREST2 = hexcol('#34482a')
SPRING = hexcol('#6a7244')   # 芽吹き前後の雑木林
FIELD = hexcol('#7d8650')
SHORE = hexcol('#8a8170')


def col_fn(x, y, z, slope):
    r = math.hypot(x - FX, y - FY)
    th = math.atan2(y - FY, x - FX)
    g1, g2, g3 = gullies(r, th)
    gv = g1 * 0.6 + g2 * 0.3 + g3 * 0.1   # 0 = 沢の底、1 = 尾根
    wob = 120 * noise.noise(Vector((x / 500, y / 500, 7)))
    # 4 月の雪:沢筋は低くまで、尾根は高くまで雪がない
    snowline = 1250 + 520 * gv ** 1.5 + wob
    if lake_k(x, y) > 0.05:
        return jitter(lib.mix(SHORE, hexcol('#5d6b5a'), lake_k(x, y)), 0.05)
    if r < 11000 and z > snowline:
        # 急な岩場や火口の縁は雪が飛んで岩がのぞく
        if (slope > 1.1 and gv > 0.6) or (r < 600 and gv > 0.75):
            return jitter(ROCK, 0.06)
        return jitter(lib.mix(SNOW, SNOW_SH, max(0.0, 0.7 - gv)), 0.02)
    if r < 11000 and z > snowline - 160:
        t = (z - snowline + 160) / 160
        base = SCREE if z > 1550 else FOREST
        return jitter(lib.mix(base, SNOW, t * 0.85), 0.06)
    if r < 11000 and z > 1600:
        return jitter(lib.mix(SCREE, SCREE2, gv), 0.08)
    if r < 11000 and z > 1350:
        # 森林限界(ダケカンバやカラマツがまばらに)
        return jitter(lib.mix(FOREST, SCREE, (z - 1350) / 250), 0.1)
    if z > 650 or slope > 0.35:
        return jitter(lib.mix(FOREST, FOREST2, 0.5 + 0.5 * fbm(x / 300, y / 300, 2, seed=3)), 0.1)
    n = 0.5 + 0.5 * fbm(x / 400, y / 400, 2)
    if z < 300:
        # 畑のつぎはぎ(田んぼ・畑・草地)
        cell = (int(math.floor((x + 9000) / 140)) * 7 + int(math.floor((y + 9000) / 95)) * 13) % 5
        fc = [hexcol('#7b6a4e'), hexcol('#8a8a52'), hexcol('#6b7d43'), hexcol('#9c8a62'), hexcol('#5f7040')][cell]
        return jitter(lib.mix(fc, FOREST2, max(0.0, fbm(x / 700, y / 700, 2, seed=31) + 0.05) * 1.4), 0.08)
    if r < 13500:
        return jitter(lib.mix(FOREST2, SPRING, n), 0.1)
    return jitter(lib.mix(FIELD, SPRING, n), 0.1)


def build_fuji():
    b = Builder('fuji', ao=False)
    seg = 960
    R_OUT = 12600.0
    N = 230
    rings = [R_OUT * (k / N) ** 1.6 for k in range(N + 1)]
    verts = []
    vcol = []
    for k, r in enumerate(rings):
        for i in range(seg):
            th = 2 * math.pi * i / seg
            x, y = FX + math.cos(th) * r, FY + math.sin(th) * r
            z = H(x, y) if r > 1 else fuji_h(x, y)
            if r > 12000:
                z -= 18 * (r - 12000) / 600  # 外の縁は手前の地面の下にもぐる
            verts.append((x, y, z))
    # 頂点ごとの傾き(半径方向の差)
    for k, r in enumerate(rings):
        for i in range(seg):
            a = k * seg + i
            kk = min(N, k + 1)
            k0 = max(0, k - 1)
            p1, p0 = verts[kk * seg + i], verts[k0 * seg + i]
            dr = math.hypot(p1[0] - p0[0], p1[1] - p0[1]) or 1
            x, y, z = verts[a]
            vcol.append(col_fn(x, y, z, abs(p1[2] - p0[2]) / dr))
    faces = []
    cols = []
    for k in range(N):
        for i in range(seg):
            a = k * seg + i
            bb = k * seg + (i + 1) % seg
            q = (a, bb, bb + seg, a + seg)
            faces.append(q)
            cols.append([vcol[j] for j in q])
    b.mesh(verts, faces, 'ground', SNOW, smooth=True, colfn=lambda fi, fc: cols[fi])
    return b


def build_far_ground():
    def h(x, y):
        r = math.hypot(x - FX, y - FY)
        z = H(x, y)
        if r < 12300:
            z -= 30  # 富士山の下に隠す
        if abs(x) < 2600 and -2600 < y < 2600:
            z -= 25  # 近くの細かい地面の下に隠す
        # 遠くの山並み
        far = math.hypot(x, y - 8000)
        if far > 22000:
            z += (far - 22000) * 0.08 * (0.6 + 0.4 * fbm(x / 6000, y / 6000, 3, seed=9))
        return z
    return lib.terrain('fuji_far', -40000, -30000, 40000, 50000, 160, 160, h, col_fn, skirt=200)


def build_near_ground():
    def col(x, y, z, s):
        if math.hypot(x, y + 5) < 26:
            return hexcol('#9a9384')
        if y > 220 and z < 30:
            # 町の道と田畑
            if (int((x + 5000) / 60) + int((y + 5000) / 45)) % 7 == 0:
                return jitter(hexcol('#7c8656'), 0.1)
            return jitter(hexcol('#6f6a60'), 0.08)
        return jitter(lib.mix(hexcol('#3b5a2f'), hexcol('#55703a'), 0.5 + 0.5 * fbm(x / 120, y / 120, 2)), 0.1)
    return lib.terrain('fuji_near', -2700, -2700, 2700, 2700, 240, 240, H, col, skirt=40)


def roof(b, cx, cy, z, half_eave, half_top, rise, lift, col, under_col, seg_u=10, seg_v=4):
    """反りのある屋根(四方)。軒先の四隅がはね上がる"""
    for k in range(4):
        R = Matrix.Rotation(math.pi / 2 * k, 3, 'Z')
        def P(u, v, down=0.0):
            d = half_eave + (half_top - half_eave) * v
            zz = z + rise * (v ** 0.7) + lift * (abs(u) ** 5) * (1 - v) ** 2 - down
            p = R @ Vector((u * d, -d, zz))
            return (cx + p.x, cy + p.y, p.z)
        for i in range(seg_u):
            u0 = -1 + 2 * i / seg_u
            u1 = -1 + 2 * (i + 1) / seg_u
            for j in range(seg_v):
                v0, v1 = j / seg_v, (j + 1) / seg_v
                b.poly([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], 'roof', col, smooth=True)
            # 軒の厚みと裏
            b.poly([P(u0, 0, 0.55), P(u1, 0, 0.55), P(u1, 0), P(u0, 0)], 'roof', scale(col, 0.75))
            b.poly([P(u1, 0, 0.55), P(u0, 0, 0.55), P(u0, 0.45, 0.4), P(u1, 0.45, 0.4)], 'paint', under_col)


def build_pagoda(rng):
    b = Builder('pagoda', ao=True, ao_dist=6)
    VERM = hexcol('#c9392f')
    WALL = hexcol('#efe6d6')
    ROOF = hexcol('#3a3936')
    BRONZE = hexcol('#5a5143')
    gz = PAD
    # 石の基壇
    b.aabox(-7, -7, gz - 3, 7, 7, gz + 1.2, 'stone', hexcol('#a59d8c'))
    b.aabox(-6.2, -6.2, gz + 1.2, 6.2, 6.2, gz + 1.6, 'stone', hexcol('#b3ab9a'))
    z = gz + 1.6
    for s in range(5):
        hw = 4.0 - s * 0.38
        hgt = 3.6 if s == 0 else 2.6
        # 柱と壁
        b.aabox(-hw, -hw, z, hw, hw, z + hgt, 'paint', WALL)
        for k in range(4):
            for u in (-1, -1 / 3, 1 / 3, 1):
                R = Matrix.Rotation(math.pi / 2 * k, 3, 'Z')
                p = R @ Vector((u * hw, -hw - 0.05, 0))
                b.aabox(p.x - 0.22, p.y - 0.22, z, p.x + 0.22, p.y + 0.22, z + hgt, 'paint', VERM)
            # 扉と連子窓(朱の枠に暗い格子)
            R = Matrix.Rotation(math.pi / 2 * k, 3, 'Z')
            for u in (-2 / 3, 0, 2 / 3):
                p = R @ Vector((u * hw, -hw - 0.08, 0))
                q = R @ Vector((0.9, 0, 0))
                M = Matrix.Translation((p.x, p.y, z + hgt * 0.45)) @ Matrix.Rotation(math.pi / 2 * k, 4, 'Z')
                b.box(M, hw * 0.5, 0.1, hgt * 0.62, 'paint', hexcol('#5b2a22') if u == 0 else hexcol('#3c2c25'))
            # 頭貫(朱の横木)
            p0 = R @ Vector((-hw - 0.3, -hw - 0.1, 0))
            p1 = R @ Vector((hw + 0.3, -hw - 0.1, 0))
            b.beam((p0.x, p0.y, z + hgt - 0.3), (p1.x, p1.y, z + hgt - 0.3), 0.35, 0.35, 'paint', VERM)
        # 組物(軒を支える)
        z += hgt
        b.aabox(-hw - 0.6, -hw - 0.6, z, hw + 0.6, hw + 0.6, z + 0.6, 'paint', VERM)
        # 屋根
        eave = hw + 2.6 - s * 0.08
        roof(b, 0, 0, z + 0.55, eave, hw * 0.55, 1.5, 0.9, jitter(ROOF, 0.03, rng), hexcol('#e8dcc4'))
        # 次の層の縁側と高欄
        z += 1.9
        if s < 4:
            nhw = 4.0 - (s + 1) * 0.38
            b.aabox(-nhw - 0.5, -nhw - 0.5, z - 0.2, nhw + 0.5, nhw + 0.5, z, 'paint', VERM)
            for k in range(4):
                R = Matrix.Rotation(math.pi / 2 * k, 3, 'Z')
                p0 = R @ Vector((-nhw - 0.45, -nhw - 0.45, 0))
                p1 = R @ Vector((nhw + 0.45, -nhw - 0.45, 0))
                b.beam((p0.x, p0.y, z + 0.55), (p1.x, p1.y, z + 0.55), 0.1, 0.1, 'paint', VERM)
    # 相輪(青銅の 9 つの輪)
    b.aabox(-1.0, -1.0, z - 0.6, 1.0, 1.0, z + 0.4, 'roof', ROOF)
    b.lathe([(0.9, 0), (0.9, 0.5), (0.5, 0.8)], (0, 0, z + 0.4), seg=12, mat='iron', col=BRONZE)
    b.cyl((0, 0, z + 1.0), (0, 0, z + 9.5), 0.18, 0.14, seg=8, mat='iron', col=BRONZE)
    for i in range(9):
        zz = z + 1.8 + i * 0.68
        b.cyl((0, 0, zz), (0, 0, zz + 0.16), 0.75 - i * 0.03, seg=12, mat='iron', col=BRONZE)
    b.lathe([(0.0, 0), (0.45, 0.3), (0.5, 0.6), (0.0, 1.2)], (0, 0, z + 9.0), seg=10, mat='iron', col=BRONZE)

    # 階段(参道)と鳥居
    for i in range(60):
        y = 12 + i * 3.2
        z0 = H(0, y)
        b.aabox(-2.5, y - 1.6, z0 - 1, 2.5, y + 1.6, z0 + 0.25, 'stone', jitter(hexcol('#8f8778'), 0.05, rng))
    ty = 205
    tz = H(0, ty)
    for sx in (-3.2, 3.2):
        b.cyl((sx, ty, tz - 1), (sx, ty, tz + 8), 0.42, 0.36, seg=12, mat='paint', col=VERM)
    b.beam((-5.2, ty, tz + 8.4), (5.2, ty, tz + 8.4), 0.8, 1.0, 'paint', hexcol('#2a2624'))
    b.beam((-4.2, ty, tz + 6.8), (4.2, ty, tz + 6.8), 0.45, 0.45, 'paint', VERM)
    return b


def house(b, x, y, z, w, d, rot, rng, walls, roofs, h=None):
    """瓦屋根の家(壁には窓割り)"""
    floors = 1 if rng.random() < 0.3 else 2
    h = h or (lib.FACADE['gf'] + (floors - 1) * lib.FACADE['fl'] + 0.4)
    Rm = Matrix.Rotation(rot, 3, 'Z')
    wc = jitter(hexcol(rng.choice(walls)), 0.05, rng)
    rc = jitter(hexcol(rng.choice(roofs)), 0.06, rng)
    corners = []
    for px, py in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)):
        v = Rm @ Vector((px, py, 0))
        corners.append((x + v.x, y + v.y))
    lib.facade_prism(b, corners, z - 1.5, z, z + h, wc, cap=None)
    top = z + h

    def P(px, py, pz):
        v = Rm @ Vector((px, py, 0))
        return (x + v.x, y + v.y, top + pz)
    hw, hd, rh = w / 2 + 0.6, d / 2 + 0.7, 2.4 + rng.random() * 1.2
    b.poly([P(-hw, -hd, -0.3), P(hw, -hd, -0.3), P(hw, 0, rh), P(-hw, 0, rh)], 'roof', rc)
    b.poly([P(hw, hd, -0.3), P(-hw, hd, -0.3), P(-hw, 0, rh), P(hw, 0, rh)], 'roof', scale(rc, 0.9))
    b.poly([P(-hw, 0, rh), P(hw, 0, rh), P(hw, -hd, -0.3), P(-hw, -hd, -0.3)], 'roof', scale(rc, 0.5))
    b.poly([P(hw, 0, rh), P(-hw, 0, rh), P(-hw, hd, -0.3), P(hw, hd, -0.3)], 'roof', scale(rc, 0.5))
    b.poly([P(-w / 2, -d / 2, 0), P(-w / 2, 0, rh - 0.2), P(-w / 2, d / 2, 0)], 'plaster', wc)
    b.poly([P(w / 2, d / 2, 0), P(w / 2, 0, rh - 0.2), P(w / 2, -d / 2, 0)], 'plaster', wc)
    # 棟瓦
    b.beam(P(-hw, 0, rh + 0.05), P(hw, 0, rh + 0.05), 0.35, 0.3, 'roof', scale(rc, 0.7))


def build_town(rng):
    b = Builder('town', ao=False)
    trees = Builder('sakura', ao=False)
    roofs = ['#4a4f57', '#5d4b41', '#3e4b5a', '#6a6d70', '#7a4b3a', '#3d3f42']
    walls = ['#cfc6b6', '#bdb4a5', '#c9c0b0', '#d8d0c0', '#a89f91', '#9c958b']
    for gy in range(260, 5200, 26):
        for gx in range(-3000, 3000, 22):
            x = gx + rng.random() * 8
            y = gy + rng.random() * 8
            if rng.random() < 0.55 + min(0.35, gy / 9000):
                continue
            if abs(x) > 2600 or y > 2600:
                if rng.random() < 0.7:
                    continue
            z = H(x, y)
            if z > 220 or lake_k(x, y) > 0:
                continue
            w = 7 + rng.random() * 5
            d = 8 + rng.random() * 5
            h = 0 if rng.random() > 0.025 else 10 + rng.random() * 8
            rot = rng.random() * 0.2
            if abs(x) < 26 and y < 2650:
                continue  # 本町通り(下で道ぞいに並べる)
            house(b, x, y, z, w, d, rot, rng, walls, roofs, h=None if h < 9 else lib.floors_h(h, top=0.4))
    # 本町通り:富士山へまっすぐ向かう商店街(道の両側に店と家)
    road = Builder('honcho', ao=False)
    yy = 300.0
    while yy < 2650:
        z0, z1 = H(0, yy) + 0.12, H(0, yy + 20) + 0.12
        road.poly([(-6, yy, z0), (6, yy, z0), (6, yy + 20, z1), (-6, yy + 20, z1)], 'plaster', jitter(hexcol('#56575b'), 0.03, rng))
        road.poly([(-0.08, yy, z0 + 0.02), (0.08, yy, z0 + 0.02), (0.08, yy + 12, z1 + 0.02), (-0.08, yy + 12, z1 + 0.02)], 'plaster', hexcol('#d9d2b0'))
        for sx in (-1, 1):
            q = [(sx * 6, yy, z0 + 0.15), (sx * 8.5, yy, z0 + 0.15), (sx * 8.5, yy + 20, z1 + 0.15), (sx * 6, yy + 20, z1 + 0.15)]
            road.poly(q if sx > 0 else q[::-1], 'plaster', hexcol('#8f8a80'))
        yy += 20
    yy = 300.0
    while yy < 2600:
        for sx in (-1, 1):
            w = 7 + rng.random() * 4
            d = 9 + rng.random() * 4
            x = sx * (9.5 + d / 2)
            house(b, x, yy + w / 2, H(x, yy + w / 2), d, w, 0.0, rng, walls, roofs,
                  h=lib.FACADE['gf'] + lib.FACADE['fl'] * rng.choice((1, 1, 2)) + 0.4)
        yy += w + 0.6 + rng.random() * 2
    for k in range(int((2600 - 320) / 35)):
        y0 = 320 + k * 35  # 電柱と腕木
        z0 = H(-7.2, y0)
        road.cyl((-7.2, y0, z0), (-7.2, y0, z0 + 10), 0.16, 0.13, seg=6, mat='plaster', col=hexcol('#8a8a86'))
        road.beam((-8.2, y0, z0 + 9.2), (-6.2, y0, z0 + 9.2), 0.12, 0.12, 'iron', hexcol('#3a3a3a'))
    # 新倉山の桜と杉
    for i in range(1400):
        a = rng.random() * math.tau
        r = 18 + (rng.random() ** 0.7) * 520
        x = math.cos(a) * r
        y = math.sin(a) * r * 0.8 - 60
        if abs(x) < 4 and 0 < y < 210:
            continue
        if abs(x) < 45 and -150 < y < -12:
            continue  # 展望デッキからの眺めをふさがない
        z = H(x, y)
        if y < -120 or rng.random() < 0.25:
            lib.tree_conifer(trees, x, y, z, 14 + rng.random() * 10, rng, col=hexcol('#2a4026'))
        else:
            lib.tree_sakura(trees, x, y, z, 7 + rng.random() * 4, rng)
    # 町の中や川沿いの桜並木
    for i in range(500):
        x = -2200 + rng.random() * 4400
        y = 260 + rng.random() * 2200
        if rng.random() < 0.5:
            lib.tree_sakura(trees, x, y, H(x, y), 7 + rng.random() * 3, rng)
    # 富士山のふもとの森(青木ヶ原の樹海・北麓の林)は、ブラウザでまとめて描く木
    n = 0
    while n < 42000:
        x = -3800 + rng.random() * 7600
        y = 2700 + rng.random() * 9200
        z = H(x, y)
        if lake_k(x, y) > 0 or z > 1550 + 200 * rng.random():
            continue
        # 低い所は畑と雑木林がまだら(林のかたまりの所だけ木を置く)
        if z < 300 and fbm(x / 700, y / 700, 2, seed=31) < -0.05:
            continue
        if abs(x) < 30:
            continue
        if z > 600 or rng.random() < 0.55:
            lib.add_tree('conifer', x, y, z, 15 + rng.random() * 9, jitter(hexcol('#2b3f27'), 0.15, rng))
        else:
            c = rng.choice([hexcol('#6f7a45'), hexcol('#8a8a55'), hexcol('#a4a27a'), hexcol('#e2b8c4')])
            lib.add_tree('round', x, y, z, 11 + rng.random() * 6, jitter(c, 0.1, rng))
        n += 1
    # 畑の中の農家(ふもとの平らな所)
    k = 0
    while k < 900:
        x = -3500 + rng.random() * 7000
        y = 2650 + rng.random() * 3600
        z = H(x, y)
        if z > 250 or lake_k(x, y) > 0 or abs(x) < 30:
            continue
        house(b, x, y, z, 8 + rng.random() * 5, 9 + rng.random() * 4, rng.random() * 0.4, rng, walls, roofs)
        k += 1
    return b, trees, road


def build():
    rng = random.Random(3776)
    random.seed(3776)
    # 日本の家:アルミサッシの横長の窓、1 階に店
    lib.FACADE.update(gf=3.0, fl=2.8, bay=2.2, sill=0.95, ww=1.5, wh=1.15, shut=0, balc=0, shop=1,
                      lit=0.3, ribbon=0, pediment=0)
    parts = [build_fuji(), build_far_ground(), build_near_ground(), build_pagoda(rng)]
    parts += list(build_town(rng))
    for p in parts:
        p.build()
    def g(x, y, up):
        return (x, y, H(x, y) + up)
    top = PAD + 34
    keys = [
        (g(-90, -150, 30), (0, 0, PAD + 14), 16),
        (g(-55, -60, 22), (0, 0, PAD + 16), 14),
        ((-30, 4, top - 4), (0, 30, PAD + 20), 14),
        ((10, 46, top + 6), (0, 6000, 900), 20),
        (g(60, 420, 90), (0, 9000, 1500), 55),
        ((120, 2200, 380), (0, 15000, 2600), 150),
        ((180, 6500, 950), (0, 15000, 2900), 280),
        ((120, 11000, 2250), (0, 15000, 3000), 260),
        ((40, 13700, 3080), (0, 15200, 2800), 160),
        ((0, 14700, 3090), (0, 15300, 2780), 110),
        ((0, 15400, 3095), (0, 16500, 3100), 120),
        ((0, 16600, 3260), (0, 19000, 3500), 160),
    ]
    return {
        'name': '富士山',
        'place': '日本・山梨県 新倉山浅間公園',
        'caption': '標高3776m。桜と五重塔の向こうに、夜明けの富士がそびえる。',
        'year': '',
        'height': '3,776 m',
        'time': 'dawn',
        'sun': (0.82, -0.35, 0.16),
        'sky': {'turbidity': 4, 'rayleigh': 2.2, 'mie': 0.004, 'mieG': 0.82},
        'exposure': 0.5,
        'fog': {'color': '#c9cfdc', 'density': 0.000045},
        'glow': 0.0,
        'focus': [(0, 0, PAD + 15), (0, 15000, 2900)],
        'water': [{'center': (-5200, 6200, -6), 'size': [5200, 1400], 'color': '#3a5a6c'}],
        'path': [{'p': p, 'l': l, 'v': v} for p, l, v in lib.lift_path(keys, H, name='fuji')],
        'clouds': {'height': 1300, 'count': 80, 'spread': 16000, 'center': (0, 9000), 'scale': 900},
        'far': 90000,
        'speed': 1.5,
        'ao_rays': 12,
        'music': 'opening',
    }


THUMB = dict(cam_pos=(-40, -110, PAD + 46), cam_target=(0, 15000, 1500), sun_dir=(0.82, -0.35, 0.16),
             sun_col='#ffd2a0', sun_strength=3.2, lens=40)
