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
    # 放射状の沢(角度方向の細かい雑音を、半径方向にはゆっくり変える)
    gully = noise.noise(Vector((math.cos(th) * 18, math.sin(th) * 18, r / 1500)))
    gully2 = noise.noise(Vector((math.cos(th) * 55, math.sin(th) * 55, r / 600 + 3)))
    k = min(1.0, (r - CRATER_R) / 600) * min(1.0, max(0.0, (13000 - r) / 6000))
    h += (gully * 45 + gully2 * 14) * k
    # 宝永山(南東の中腹のこぶ)
    hx, hy = FX + 2600, FY - 2400
    h += 260 * math.exp(-((x - hx) ** 2 + (y - hy) ** 2) / (700 ** 2))
    # すそ野の起伏
    h += fbm(x / 3000, y / 3000, 3, seed=4.0) * 40 * min(1.0, r / 8000)
    return h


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
    return max(fuji_h(x, y), hills_h(x, y))


SNOW = hexcol('#f3f5f9')
SCREE = hexcol('#6d4b3f')
SCREE2 = hexcol('#8a5f4a')
FOREST = hexcol('#2d4128')
FOREST2 = hexcol('#3c5733')
FIELD = hexcol('#6e7d4b')


def col_fn(x, y, z, slope):
    r = math.hypot(x - FX, y - FY)
    th = math.atan2(y - FY, x - FX)
    streak = noise.noise(Vector((math.cos(th) * 30, math.sin(th) * 30, r / 900)))
    snowline = 2150 + streak * 380 + 120 * noise.noise(Vector((x / 500, y / 500, 7)))
    if z > snowline and r < 9000:
        return jitter(SNOW, 0.03)
    if z > snowline - 120 and r < 9000:
        return jitter(lib.mix(SCREE, SNOW, 0.55), 0.06)
    if r < 9000 and z > 1300 + 200 * streak:
        return jitter(lib.mix(SCREE, SCREE2, (streak + 1) / 2), 0.08)
    if r < 11000 and z > 900:
        return jitter(lib.mix(FOREST, SCREE, (z - 900) / 500), 0.08)
    if slope > 0.35:
        return jitter(FOREST, 0.12)
    if r < 16500:
        return jitter(FOREST2, 0.12)
    return jitter(lib.mix(FIELD, FOREST2, 0.5 + 0.5 * fbm(x / 400, y / 400, 2)), 0.1)


def build_fuji():
    b = Builder('fuji', ao=False)
    seg = 300
    rings = []
    N = 110
    for k in range(N + 1):
        rings.append(16500 * (k / N) ** 1.7)
    verts = []
    cols = []
    for r in rings:
        for i in range(seg):
            th = 2 * math.pi * i / seg
            x, y = FX + math.cos(th) * r, FY + math.sin(th) * r
            verts.append((x, y, H(x, y) if r > 1 else fuji_h(x, y)))
    faces = []
    for k in range(N):
        for i in range(seg):
            a = k * seg + i
            bb = k * seg + (i + 1) % seg
            faces.append((a, bb, bb + seg, a + seg))
    # 面の色(中心の高さと傾きから)
    fcols = []
    for (a, bb, c, d) in faces:
        p = [verts[a], verts[bb], verts[c], verts[d]]
        cx = sum(q[0] for q in p) / 4
        cy = sum(q[1] for q in p) / 4
        cz = sum(q[2] for q in p) / 4
        dz = abs(verts[d][2] - verts[a][2])
        dr = math.hypot(verts[d][0] - verts[a][0], verts[d][1] - verts[a][1]) or 1
        fcols.append(col_fn(cx, cy, cz, dz / dr))
    b.mesh(verts, faces, 'ground', SNOW, smooth=True, colfn=lambda fi, fc: fcols[fi])
    return b


def build_far_ground():
    def h(x, y):
        r = math.hypot(x - FX, y - FY)
        z = H(x, y)
        if r < 16300:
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
            if z > 30:
                continue
            w = 7 + rng.random() * 5
            d = 8 + rng.random() * 5
            h = 5.5 + rng.random() * 2.5 if rng.random() > 0.025 else 10 + rng.random() * 8
            rot = rng.random() * 0.2
            M = Matrix.Translation((x, y, z + (h - 1.5) / 2)) @ Matrix.Rotation(rot, 4, 'Z')
            b.box(M, w, d, h + 1.5, 'plaster', jitter(hexcol(rng.choice(walls)), 0.05, rng), caps=True)
            # 切妻屋根(軒は壁より少し張り出す)
            rc = jitter(hexcol(rng.choice(roofs)), 0.06, rng)
            Rm = Matrix.Rotation(rot, 3, 'Z')
            top = z + h

            def P(px, py, pz):
                v = Rm @ Vector((px, py, 0))
                return (x + v.x, y + v.y, top + pz)
            hw, hd, rh = w / 2 + 0.6, d / 2 + 0.7, 2.4 + rng.random() * 1.2
            b.poly([P(-hw, -hd, -0.3), P(hw, -hd, -0.3), P(hw, 0, rh), P(-hw, 0, rh)], 'roof', rc)
            b.poly([P(hw, hd, -0.3), P(-hw, hd, -0.3), P(-hw, 0, rh), P(hw, 0, rh)], 'roof', scale(rc, 0.9))
            b.poly([P(-hw, 0, rh), P(hw, 0, rh), P(hw, -hd, -0.3), P(-hw, -hd, -0.3)], 'roof', scale(rc, 0.5))
            b.poly([P(hw, 0, rh), P(-hw, 0, rh), P(-hw, hd, -0.3), P(hw, hd, -0.3)], 'roof', scale(rc, 0.5))
            b.poly([P(-w / 2, -d / 2, 0), P(-w / 2, 0, rh - 0.2), P(-w / 2, d / 2, 0)], 'plaster', jitter(hexcol(rng.choice(walls)), 0.05, rng))
            b.poly([P(w / 2, d / 2, 0), P(w / 2, 0, rh - 0.2), P(w / 2, -d / 2, 0)], 'plaster', jitter(hexcol(rng.choice(walls)), 0.05, rng))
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
    return b, trees


def build():
    rng = random.Random(3776)
    random.seed(3776)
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
        'path': [{'p': p, 'l': l, 'v': v} for p, l, v in keys],
        'clouds': {'height': 1300, 'count': 80, 'spread': 16000, 'center': (0, 9000), 'scale': 900},
        'far': 90000,
        'speed': 1.5,
        'ao_rays': 12,
        'music': 'opening',
    }


THUMB = dict(cam_pos=(-40, -110, PAD + 46), cam_target=(0, 15000, 1500), sun_dir=(0.82, -0.35, 0.16),
             sun_col='#ffd2a0', sun_strength=3.2, lens=40)
