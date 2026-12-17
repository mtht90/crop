"""万里の長城(中国・北京郊外、慕田峪のあたり)— 秋の朝、谷に霧

山の尾根に沿って城壁がうねり、数百 m ごとに望楼(見張りの塔)が立つ。
城壁の道を先に決め、そこが尾根になるように地形を盛り上げる。
城壁:高さ 7〜8m、上の通路は幅 4〜5m、外側に凸凹の胸壁(女墻)。
"""

import math
import random

from mathutils import Matrix, Vector

import lib
from lib import Builder, hexcol, jitter, scale, fbm, ridged

# 城壁の通り道(平面)。尾根にのせる
CTRL = [(-3200, -900), (-2400, -400), (-1700, -650), (-1100, -150), (-500, 100), (0, -60),
        (550, 260), (1000, 700), (1600, 520), (2200, 980), (2900, 1500), (3600, 1300)]


def catmull(pts, n):
    out = []
    for i in range(len(pts) - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(len(pts) - 1, i + 2)]
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
                                    (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(2)))
    out.append(pts[-1])
    return out


ROUTE = catmull(CTRL, 60)

# 道の長さ
SEG_S = [0.0]
for i in range(1, len(ROUTE)):
    SEG_S.append(SEG_S[-1] + math.dist(ROUTE[i - 1], ROUTE[i]))


def base_h(x, y):
    """燕山山脈の山々(尾根が鋭くとがった山)"""
    return 60 + 380 * ridged(x / 1400, y / 1400, 5, seed=3.0) + 45 * fbm(x / 600, y / 600, 3, seed=1.0)


# 尾根の高さ:城壁の通り道にそった山の高さをならしたもの + 少し上(城壁は山の頂を渡っていく)
_raw = [base_h(x, y) for x, y in ROUTE]
_RZ = []
for i in range(len(ROUTE)):
    w = [_raw[j] for j in range(max(0, i - 9), min(len(ROUTE), i + 10))]
    _RZ.append(sum(w) / len(w) + 28)


def ridge_z(s):
    i = 0
    lo, hi = 0, len(SEG_S) - 1
    while lo < hi - 1:
        m = (lo + hi) // 2
        if SEG_S[m] <= s:
            lo = m
        else:
            hi = m
    i = lo
    t = (s - SEG_S[i]) / max(1e-6, SEG_S[i + 1] - SEG_S[i]) if i + 1 < len(SEG_S) else 0
    t = min(1.0, max(0.0, t))
    return _RZ[i] + (_RZ[min(i + 1, len(_RZ) - 1)] - _RZ[i]) * t + 5 * math.sin(s / 90)


# 近い点を探すための格子
_GRID = {}
for i, (x, y) in enumerate(ROUTE):
    _GRID.setdefault((int(x // 200), int(y // 200)), []).append(i)


def nearest(x, y):
    best = (1e18, 0, 0.0)
    gx, gy = int(x // 200), int(y // 200)
    for dx in range(-3, 4):
        for dy in range(-3, 4):
            for i in _GRID.get((gx + dx, gy + dy), []):
                px, py = ROUTE[i]
                d = (px - x) ** 2 + (py - y) ** 2
                if d < best[0]:
                    best = (d, i, SEG_S[i])
    if best[0] >= 1e18:
        return 1e9, 0.0
    return math.sqrt(best[0]), best[2]


def H(x, y):
    d, s = nearest(x, y)
    base = base_h(x, y)
    if d > 1e8:
        return base
    rz = ridge_z(s)
    # 尾根:城壁の真下は平ら(幅 6m)、そこから急に落ちる
    w = max(0.0, d - 5)
    fall = rz - w * 0.62 - 0.0012 * w * w - 18 * (1 - math.exp(-w / 25))
    # まわりの山は城壁より低く削る(城壁が山に埋もれないように)
    carved = max(min(base, rz - 4 - 0.28 * w), fall)
    # 離れるほど元の山に戻す(近い点を探す範囲 600m の手前でつなぐ)
    t = min(1.0, max(0.0, (w - 220) / 300))
    t = t * t * (3 - 2 * t)
    z = carved + (base - carved) * t
    k = min(1.0, w / 30)
    return z + 6 * fbm(x / 60, y / 60, 2, seed=6) * k - 1.0 * (1 - k)


def build_terrain():
    rng = random.Random(5)
    AUT = [hexcol(c) for c in ['#b5522c', '#c97a2e', '#d9a441', '#8a3a24', '#6f7d3a', '#a7472a', '#4f6530', '#c58b3b']]

    def col(x, y, z, s):
        # 紅葉の森を上から見た色:木のかたまりごとに赤・橙・黄・緑のまだら
        a = 0.5 + 0.5 * fbm(x / 70, y / 70, 2, seed=5)
        b2 = 0.5 + 0.5 * fbm(x / 260, y / 260, 3, seed=11)
        pal = [hexcol('#a83c1e'), hexcol('#c8662a'), hexcol('#d9a03a'), hexcol('#6b7a30'), hexcol('#8f2e1c'),
               hexcol('#b7802e'), hexcol('#4a5d2a'), hexcol('#c4512a')]
        i = int(a * 7.99)
        c = lib.mix(pal[i], pal[(i + 3) % 8], b2 * 0.5)
        # 谷は暗く(木の影)、尾根は明るい
        c = lib.mix(scale(c, 0.85 + 0.25 * b2), hexcol('#5e4630'), 0.22)
        if s > 1.4:
            c = lib.mix(c, hexcol('#7d7468'), min(1, (s - 1.4) * 2))
        return jitter(c, 0.07)

    near = lib.terrain('wall_hills', -3600, -2600, 4000, 3200, 380, 290, H, col, skirt=60)

    def hfar(x, y):
        if -3000 < x < 3400 and -2000 < y < 2600:
            return 0.0  # 近くの地形の下に隠す(粗い三角形が谷から突き出さないように)
        # 近くの地形と同じ山を、遠くへ行くほど高く(境目で段にならないように)
        out = max(-3600 - x, x - 4000, -2600 - y, y - 3200, 0.0)
        z = (H(x, y) if out < 1 else base_h(x, y)) - 25
        return z + 700 * ridged(x / 5000, y / 5000, 4, seed=7.0) * min(1.0, out / 7000)

    def colfar(x, y, z, s):
        return col(x, y, z, s)

    far = lib.terrain('wall_far', -30000, -30000, 30000, 30000, 150, 150, hfar, colfar, skirt=300)
    return near, far


def build_wall(rng):
    b = Builder('greatwall', ao=True, ao_dist=10)
    BRICK = hexcol('#9c9282')
    BRICK2 = hexcol('#b3a894')
    TOP = hexcol('#8b8478')
    step = 3.0
    # 道を等間隔に並べ直す
    pts = []
    total = SEG_S[-1]
    s = 0.0
    i = 0
    while s < total:
        while i < len(SEG_S) - 2 and SEG_S[i + 1] < s:
            i += 1
        t = (s - SEG_S[i]) / max(1e-6, SEG_S[i + 1] - SEG_S[i])
        x = ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * t
        y = ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * t
        pts.append((x, y, ridge_z(s), s))
        s += step
    towers = []
    next_tower = 60
    half = 3.0
    wall_h = 6.5
    for k in range(len(pts) - 1):
        x0, y0, z0, s0 = pts[k]
        x1, y1, z1, s1 = pts[k + 1]
        dx, dy = x1 - x0, y1 - y0
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        # 通路は段々(急な所は階段に)
        zt0 = z0 + wall_h
        zt1 = z1 + wall_h
        zt = round(((zt0 + zt1) / 2) / 0.6) * 0.6 if abs(z1 - z0) > 0.4 else (zt0 + zt1) / 2
        c = jitter(BRICK, 0.06, rng)
        # 壁の本体(両側面と上面)、底は地面の下まで
        def P(px, py, side, z):
            return (px + nx * side, py + ny * side, z)
        bot = min(z0, z1) - 14
        for side, sgn in ((half + 0.3, 1), (-half - 0.3, -1)):
            q = [P(x0, y0, side, bot), P(x1, y1, side, bot), P(x1, y1, side, zt), P(x0, y0, side, zt)]
            if sgn < 0:
                q = list(reversed(q))
            b.poly(q, 'stone', c)
        b.poly([P(x0, y0, -half, zt), P(x1, y1, -half, zt), P(x1, y1, half, zt), P(x0, y0, half, zt)][::-1],
               'stone', jitter(TOP, 0.05, rng))
        # 段の蹴上げ
        b.poly([P(x0, y0, -half - 0.3, zt), P(x0, y0, half + 0.3, zt), P(x0, y0, half + 0.3, zt - 0.6), P(x0, y0, -half - 0.3, zt - 0.6)],
               'stone', scale(TOP, 0.8))
        # 胸壁:外側(+n)は凸凹、内側(-n)は低い手すり壁
        for side, hgt, crenel in ((half + 0.3, 1.9, True), (-half - 0.3, 1.1, False)):
            inner = side - 0.55 if side > 0 else side + 0.55
            zc = zt + hgt
            if crenel and k % 2 == 0:
                zc = zt + 1.1  # 狭間(すき間)
            quad = [P(x0, y0, inner, zt), P(x1, y1, inner, zt), P(x1, y1, inner, zc), P(x0, y0, inner, zc)]
            if side < 0:
                quad = list(reversed(quad))
            b.poly(list(reversed(quad)), 'stone', scale(c, 0.92))
            b.poly([P(x0, y0, side, zc), P(x1, y1, side, zc), P(x1, y1, inner, zc), P(x0, y0, inner, zc)] if side > 0 else
                   [P(x0, y0, inner, zc), P(x1, y1, inner, zc), P(x1, y1, side, zc), P(x0, y0, side, zc)], 'stone', BRICK2)
            # 外側の面を胸壁の高さまで延ばす
            ext = [P(x0, y0, side, zt), P(x1, y1, side, zt), P(x1, y1, side, zc), P(x0, y0, side, zc)]
            if side < 0:
                ext = list(reversed(ext))
            b.poly(ext, 'stone', c)
            # 胸壁の端(切り口)
            b.poly([P(x0, y0, side, zt), P(x0, y0, side, zc), P(x0, y0, inner, zc), P(x0, y0, inner, zt)] if side > 0 else
                   [P(x0, y0, inner, zt), P(x0, y0, inner, zc), P(x0, y0, side, zc), P(x0, y0, side, zt)], 'stone', scale(c, 0.85))
        if s0 > next_tower:
            towers.append((x0, y0, zt, math.atan2(dy, dx)))
            next_tower = s0 + 280 + rng.random() * 180
    # 望楼
    for (x, y, zt, ang) in towers:
        tw = 6.0
        th = 8.5
        M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(ang, 4, 'Z')
        TB = hexcol('#a39886')
        b.box(M @ Matrix.Translation((0, 0, zt - 8 + (th + 8) / 2)), tw * 2 + 2, tw * 2, th + 8, 'stone', TB)
        b.box(M @ Matrix.Translation((0, 0, zt + th + 0.3)), tw * 2 + 2.6, tw * 2 + 0.6, 0.6, 'stone', scale(TB, 0.9))
        # アーチ窓(各面 3 つ)
        for k in range(4):
            R = Matrix.Rotation(math.pi / 2 * k, 4, 'Z')
            half_w = (tw + 1) if k % 2 == 0 else tw
            for u in (-0.55, 0, 0.55):
                if k % 2 == 1 and u == 0:
                    continue
                Mw = M @ R @ Matrix.Translation((u * half_w * 1.1, -(tw if k % 2 == 0 else tw + 1) - 0.01, zt + 2.4))
                Mw = Mw @ Matrix.Rotation(0, 4, 'Z')
                b.arch_panel(Mw @ Matrix.Rotation(math.pi, 4, 'Z'),
                             2.6, 3.4, 1.4, 1.8, 2.6, 0.8, 'stone', TB, back=True, back_col=hexcol('#2a2622'), seg=6)
        # 屋上の胸壁
        for k in range(4):
            R = Matrix.Rotation(math.pi / 2 * k, 4, 'Z')
            hw = tw + 1.3 if k % 2 == 0 else tw + 0.3
            n = 7
            for i in range(n):
                u = -hw + (i + 0.5) * 2 * hw / n
                Mb = M @ R @ Matrix.Translation((u, -(tw + 0.3 if k % 2 == 0 else tw + 1.3), zt + th + 1.4))
                b.box(Mb, 2 * hw / n * 0.6, 0.6, 1.6, 'stone', BRICK2)
        # 一部の塔には瓦屋根の小屋
        if rng.random() < 0.45:
            Mr = M @ Matrix.Translation((0, 0, zt + th + 0.6))
            b.box(Mr @ Matrix.Translation((0, 0, 1.6)), 6, 5, 3.2, 'stone', hexcol('#b8ad99'))
            for sgn in (-1, 1):
                p = [Mr @ Vector(v) for v in [(-4, sgn * 3.6, 3.0), (4, sgn * 3.6, 3.0), (4, 0, 5.2), (-4, 0, 5.2)]]
                b.poly(p if sgn < 0 else list(reversed(p)), 'roof', hexcol('#4b4a48'))
    return b, pts


def build_forest(rng, pts):
    """紅葉の森(ブラウザ側でインスタンス描画)"""
    AUT = [hexcol(c) for c in ['#b84a26', '#d28a2c', '#e0b040', '#8f3522', '#6e7a36', '#c9632b', '#486130', '#a8582a']]
    n = 0
    tries = 0
    while n < 60000 and tries < 300000:
        tries += 1
        x = -3400 + rng.random() * 7200
        y = -2400 + rng.random() * 5400
        d, s = nearest(x, y)
        if d < 9 or d > 1400:
            continue
        z = H(x, y)
        dens = 0.85 + 0.35 * fbm(x / 300, y / 300, 2, seed=2)
        if rng.random() > dens:
            continue
        if rng.random() < 0.18:
            lib.add_tree('conifer', x, y, z, 10 + rng.random() * 7, jitter(hexcol('#2e4528'), 0.15, rng))
        else:
            lib.add_tree('round', x, y, z, 8 + rng.random() * 7, jitter(rng.choice(AUT), 0.12, rng))
        n += 1
    return None


def build():
    rng = random.Random(220)
    random.seed(220)
    near, far = build_terrain()
    wall, pts = build_wall(rng)
    build_forest(rng, pts)
    for p in (near, far, wall):
        p.build()

    def at(s, up=0.0, side=0.0):
        k = min(len(pts) - 2, int(s / 3.0))
        x0, y0, z0, _ = pts[k]
        x1, y1, _, _ = pts[k + 1]
        dx, dy = x1 - x0, y1 - y0
        L = math.hypot(dx, dy) or 1
        x, y = x0 - dy / L * side, y0 + dx / L * side
        # 地面より必ず上に(城壁の横は谷へ落ちたり、支尾根で盛り上がったりする)
        g = max(H(x + ox, y + oy) for ox in (-30, 0, 30) for oy in (-30, 0, 30))
        return (x, y, max(z0 + 7 + up, g + 16))

    S = SEG_S[-1]
    keys = []
    # 城壁のすぐ上を滑るように進み、尾根を越えて谷へ、また城壁へ戻る
    plan = [(0.18, 30, 60, 50), (0.24, 14, 22, 36), (0.3, 9, 8, 30), (0.36, 12, -14, 30), (0.42, 26, -40, 34),
            (0.5, 60, -120, 50), (0.58, 45, -60, 45), (0.64, 16, -6, 34), (0.7, 12, 10, 32), (0.77, 40, 60, 40),
            (0.86, 140, 150, 60), (0.95, 300, 120, 80)]
    for f, up, side, v in plan:
        p = at(S * f, up, side)
        l = at(S * min(1.0, f + 0.06), 0, 0)
        keys.append((p, l, v))
    return {
        'name': '万里の長城',
        'place': '中国・北京 慕田峪',
        'caption': '総延長2万km超。紅葉の尾根を、城壁がどこまでもうねっていく。',
        'year': '紀元前7世紀〜',
        'height': '20,000 km+',
        'time': 'morning',
        'sun': (0.6, -0.7, 0.32),
        'sky': {'turbidity': 7, 'rayleigh': 1.6, 'mie': 0.008, 'mieG': 0.8},
        'exposure': 0.45,
        'fog': {'color': '#d7d4cc', 'density': 0.00028},
        'glow': 0.0,
        'focus': [at(S * f, 0, 0) for f in (0.3, 0.5, 0.7)],
        'water': [],
        'path': [{'p': p, 'l': l, 'v': v} for p, l, v in lib.lift_path(keys, H, name='greatwall')],
        'clouds': {'height': 260, 'count': 70, 'spread': 5000, 'center': (0, 0), 'scale': 260, 'mist': True},
        'speed': 1.75,
        'ao_rays': 10,
        'music': 'journey',
    }


def THUMB():
    S = SEG_S[-1]
    def at(f, up, side):
        s = S * f
        i = max(0, min(len(SEG_S) - 2, next(k for k in range(len(SEG_S)) if SEG_S[k] >= s) - 1))
        x0, y0 = ROUTE[i]
        x1, y1 = ROUTE[i + 1]
        dx, dy = x1 - x0, y1 - y0
        L = math.hypot(dx, dy) or 1
        return (x0 - dy / L * side, y0 + dx / L * side, ridge_z(s) + 7 + up)
    return dict(cam_pos=at(0.25, 30, 45), cam_target=at(0.34, -10, 0), sun_dir=(0.6, -0.7, 0.32),
                sun_col='#fff0d8', sun_strength=3.4, lens=30)
