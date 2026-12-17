"""そらめぐり — Blender で名所を組み立てるための共通部品

Blender(bpy)の上で動かす。座標はメートル、Z が上(Blender の流儀)。
書き出し(glTF)のときに Y が上へ変わるので、ブラウザ側に渡す数値(飛ぶ道など)は
to_three() で変換してから JSON に入れる。

色はすべて頂点カラー(Col)に焼き込む。
  面ごとの色 × ゆらぎ × 環境遮蔽(AO:すき間ほど暗くなる)
を 1 本の頂点カラーにまとめるので、テクスチャなしでも石の継ぎ目や
鉄骨の奥まりが出る。材質ごとに変えるのは粗さ・金属感・発光だけ。
"""

import math
import random

import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

# ---------------------------------------------------------------- 色

def hexcol(h):
    """'#rrggbb'(sRGB)→ 線形の (r, g, b)"""
    h = h.lstrip('#')
    out = []
    for i in range(3):
        c = int(h[i * 2:i * 2 + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def scale(c, s):
    return (c[0] * s, c[1] * s, c[2] * s)


def jitter(c, amt, rng=random):
    """明るさと色味を少しだけ散らす(石・瓦・葉のばらつき)"""
    k = 1.0 + (rng.random() * 2 - 1) * amt
    w = (rng.random() * 2 - 1) * amt * 0.35
    return (max(0, c[0] * k * (1 + w)), max(0, c[1] * k), max(0, c[2] * k * (1 - w)))


# ---------------------------------------------------------------- 材質

# 名前 → (粗さ, 金属, 発光の強さ)。発光色は頂点カラーではなく emissive で指定する。
MATERIALS = {
    'stone': (0.85, 0.0, 0.0),
    'marble': (0.35, 0.0, 0.0),
    'iron': (0.55, 0.6, 0.0),
    'paint': (0.5, 0.1, 0.0),
    'roof': (0.6, 0.15, 0.0),
    'gold': (0.25, 1.0, 0.0),
    'glass': (0.08, 0.4, 0.0),
    'foliage': (0.9, 0.0, 0.0),
    'ground': (0.95, 0.0, 0.0),
    'sand': (0.92, 0.0, 0.0),
    'snow': (0.6, 0.0, 0.0),
    'water_bed': (0.3, 0.0, 0.0),
    'plaster': (0.9, 0.0, 0.0),
    'facade': (0.9, 0.0, 0.0),
    'glow_warm': (0.5, 0.0, 1.0),   # 夜に光る(ブラウザ側で強さを調整)
    'glow_lamp': (0.5, 0.0, 4.0),
    'cable': (0.4, 0.5, 0.0),
}

EMISSIVE_COLOR = {
    'glow_warm': '#ffb45a',
    'glow_lamp': '#fff0c8',
}


def get_material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    rough, metal, emit = MATERIALS[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    p = nt.nodes.get('Principled BSDF')
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emit > 0:
        ec = hexcol(EMISSIVE_COLOR.get(name, '#ffffff'))
        p.inputs['Emission Color'].default_value = (*ec, 1)
        p.inputs['Emission Strength'].default_value = emit
    return m


# ---------------------------------------------------------------- 形の組み立て

class Builder:
    """頂点と面をためていき、最後に 1 つのオブジェクトにする(速い)。

    add_* はすべて「面ごとの色」をとる。smooth=True の面はなめらかに陰影がつく。
    """

    def __init__(self, name, ao=True, ao_dist=12.0):
        self.name = name
        self.v = []
        self.f = []
        self.fmat = []
        self.fcol = []
        self.fsmooth = []
        self.fuv = []  # 面ごとの UV(角ごと、m 単位)。facade の窓割りに使う
        self.mats = []
        self.ao = ao
        self.ao_dist = ao_dist

    def _mat(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def poly(self, pts, mat, col, smooth=False, uv=None):
        base = len(self.v)
        self.v.extend(tuple(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.fmat.append(self._mat(mat))
        self.fcol.append(col)
        self.fsmooth.append(smooth)
        self.fuv.append(uv)

    def mesh(self, verts, faces, mat, col, smooth=False, colfn=None):
        """faces は verts の添字。colfn(face_index, face) で面ごとに色を変えられる"""
        base = len(self.v)
        self.v.extend(tuple(p) for p in verts)
        mi = self._mat(mat)
        for i, fc in enumerate(faces):
            self.f.append(tuple(base + k for k in fc))
            self.fmat.append(mi)
            self.fcol.append(colfn(i, fc) if colfn else col)
            self.fsmooth.append(smooth)
            self.fuv.append(None)

    # ---- 基本形
    def box(self, M, sx, sy, sz, mat, col, caps=True, jit=0.0, rng=random):
        """中心を原点とする箱を行列 M で置く"""
        hx, hy, hz = sx / 2, sy / 2, sz / 2
        c = [M @ Vector(p) for p in [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
                                       (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]]
        faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        if caps:
            faces += [(4, 5, 6, 7), (3, 2, 1, 0)]
        cc = jitter(col, jit, rng) if jit else col
        self.mesh(c, faces, mat, cc)

    def aabox(self, x0, y0, z0, x1, y1, z1, mat, col, caps=True, jit=0.0, rng=random):
        M = Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
        self.box(M, abs(x1 - x0), abs(y1 - y0), abs(z1 - z0), mat, col, caps, jit, rng)

    def beam(self, p0, p1, w, d=None, mat='iron', col=(0.2, 0.2, 0.2), up=Vector((0, 0, 1)), caps=False):
        """p0 から p1 へ渡す角材(鉄骨・柱・梁)"""
        p0, p1 = Vector(p0), Vector(p1)
        d = d or w
        axis = p1 - p0
        L = axis.length
        if L < 1e-6:
            return
        z = axis / L
        ref = up if abs(z.dot(up)) < 0.95 else Vector((1, 0, 0))
        x = ref.cross(z).normalized()
        y = z.cross(x)
        M = Matrix((
            (x.x, y.x, z.x, (p0.x + p1.x) / 2),
            (x.y, y.y, z.y, (p0.y + p1.y) / 2),
            (x.z, y.z, z.z, (p0.z + p1.z) / 2),
            (0, 0, 0, 1)))
        self.box(M, w, d, L, mat, col, caps=caps)

    def cyl(self, p0, p1, r0, r1=None, seg=12, mat='stone', col=(0.5, 0.5, 0.5), caps=True, smooth=True):
        p0, p1 = Vector(p0), Vector(p1)
        r1 = r0 if r1 is None else r1
        axis = p1 - p0
        L = axis.length
        z = axis / L
        ref = Vector((0, 0, 1)) if abs(z.z) < 0.95 else Vector((1, 0, 0))
        x = ref.cross(z).normalized()
        y = z.cross(x)
        verts = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            d = x * math.cos(a) + y * math.sin(a)
            verts.append(p0 + d * r0)
        for i in range(seg):
            a = 2 * math.pi * i / seg
            d = x * math.cos(a) + y * math.sin(a)
            verts.append(p1 + d * r1)
        faces = [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)]
        self.mesh(verts, faces, mat, col, smooth=smooth)
        if caps:
            self.poly([verts[seg + i] for i in range(seg)], mat, col)
            self.poly([verts[i] for i in reversed(range(seg))], mat, col)

    def lathe(self, profile, center=(0, 0, 0), seg=32, mat='stone', col=(0.5, 0.5, 0.5),
              smooth=True, colfn=None, sx=1.0, sy=1.0):
        """profile: [(半径, 高さ), ...] を下から上へ。Z 軸のまわりに回して器や円屋根を作る"""
        cx, cy, cz = center
        verts = []
        n = len(profile)
        for (r, z) in profile:
            for i in range(seg):
                a = 2 * math.pi * i / seg
                verts.append((cx + math.cos(a) * r * sx, cy + math.sin(a) * r * sy, cz + z))
        faces = []
        for j in range(n - 1):
            for i in range(seg):
                a = j * seg + i
                b = j * seg + (i + 1) % seg
                faces.append((a, b, b + seg, a + seg))
        cf = None
        if colfn:
            cf = lambda fi, fc: colfn(fi // seg, fi % seg)
        self.mesh(verts, faces, mat, col, smooth=smooth, colfn=cf)
        if profile[0][0] > 1e-4:
            self.poly([verts[i] for i in reversed(range(seg))], mat, col)
        if profile[-1][0] > 1e-4:
            self.poly([verts[(n - 1) * seg + i] for i in range(seg)], mat, col)

    def prism(self, pts2d, z0, z1, mat, col, M=None, caps=True, smooth=False):
        """平面の多角形(反時計回り)を z0〜z1 に押し出す"""
        M = M or Matrix.Identity(4)
        n = len(pts2d)
        bot = [M @ Vector((x, y, z0)) for x, y in pts2d]
        top = [M @ Vector((x, y, z1)) for x, y in pts2d]
        verts = bot + top
        faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        self.mesh(verts, faces, mat, col, smooth=smooth)
        if caps:
            self.poly(top, mat, col)
            self.poly(list(reversed(bot)), mat, col)

    def arch_panel(self, M, width, height, aw, spring, apex, depth, mat, col,
                   back=True, back_col=None, seg=10, pointed=False, recess_mat=None):
        """壁の一区画にアーチの開口(または奥まり)を開けたもの。

        ローカル座標:幅は X(-width/2〜width/2)、高さは Z(0〜height)、
        表面が Y=0、奥行きは -Y 方向に depth。
        aw: 開口の幅、spring: アーチの立ち上がりの高さ、apex: 頂点の高さ。
        back=True なら奥に壁を張る(奥まり)、False なら抜ける(アーケード)。
        """
        hw = width / 2
        ha = aw / 2
        # 開口の輪郭(左下 → 左の立ち上がり → 弧 → 右の立ち上がり → 右下)
        arc = []
        rise = apex - spring
        for i in range(seg + 1):
            t = i / seg
            if pointed:
                # 尖頭アーチ:左右 2 本の円弧
                if t <= 0.5:
                    u = t * 2
                    x = -ha + ha * (1 - math.cos(u * math.pi / 2))
                    z = spring + rise * math.sin(u * math.pi / 2) ** 1.25
                else:
                    u = (1 - t) * 2
                    x = ha - ha * (1 - math.cos(u * math.pi / 2))
                    z = spring + rise * math.sin(u * math.pi / 2) ** 1.25
            else:
                a = math.pi * (1 - t)
                x = math.cos(a) * ha
                z = spring + math.sin(a) * rise
            arc.append((x, z))
        outline = [(-ha, 0.0)] + arc + [(ha, 0.0)]
        # 外枠への対応:左右の脚は左右の縁へ、弧は上の縁へ
        def frame_pt(x, z, k, n):
            if k == 0:
                return (-hw, 0.0)
            if k == n - 1:
                return (hw, 0.0)
            if k == 1:
                return (-hw, z)
            if k == n - 2:
                return (hw, z)
            return (x, height)
        n = len(outline)
        F = [frame_pt(x, z, k, n) for k, (x, z) in enumerate(outline)]
        V = lambda x, y, z: M @ Vector((x, y, z))
        # 表面の帯(開口と外枠の間)
        for k in range(n - 1):
            a, b = outline[k], outline[k + 1]
            fa, fb = F[k], F[k + 1]
            self.poly([V(a[0], 0, a[1]), V(fa[0], 0, fa[1]), V(fb[0], 0, fb[1]), V(b[0], 0, b[1])], mat, col)
        # 左上・右上の角を埋める
        self.poly([V(-hw, 0, F[1][1]), V(-hw, 0, height), V(outline[2][0], 0, height)], mat, col)
        self.poly([V(hw, 0, F[n - 2][1]), V(outline[n - 3][0], 0, height), V(hw, 0, height)], mat, col)
        # 開口の内側(トンネル)
        rm = recess_mat or mat
        rc = scale(col, 0.82)
        for k in range(n - 1):
            a, b = outline[k], outline[k + 1]
            if k == 0 or k == n - 2:
                pass
            self.poly([V(a[0], 0, a[1]), V(b[0], 0, b[1]), V(b[0], -depth, b[1]), V(a[0], -depth, a[1])], rm, rc)
        if back:
            bc = back_col or scale(col, 0.7)
            pts = [V(x, -depth, z) for (x, z) in reversed(outline)]
            self.poly(pts, rm, bc)
        # 外側の厚み(上と左右)
        self.poly([V(-hw, 0, height), V(-hw, -depth, height), V(hw, -depth, height), V(hw, 0, height)], mat, col)

    # ---- 仕上げ
    def build(self, collection=None, rng_seed=1):
        if not self.f:
            return None
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        for m in self.mats:
            me.materials.append(get_material(m))
        nf = len(me.polygons)
        mi = self.fmat[:nf]
        me.polygons.foreach_set('material_index', mi)
        me.polygons.foreach_set('use_smooth', self.fsmooth[:nf])
        if any(u is not None for u in self.fuv):
            uvl = me.uv_layers.new(name='UVMap')
            flat = []
            for u, fc in zip(self.fuv[:nf], self.f[:nf]):
                if u is None:
                    flat.extend((0.0, -50.0) * len(fc))
                else:
                    for uu in u:
                        flat.extend(uu)
            uvl.data.foreach_set('uv', flat)
        ob = bpy.data.objects.new(self.name, me)
        (collection or bpy.context.scene.collection).objects.link(ob)
        ob['ao'] = self.ao
        ob['ao_dist'] = self.ao_dist
        ob['fcol'] = 0  # 目印
        _FACE_COLORS[ob.name] = self.fcol[:nf]
        return ob


_FACE_COLORS = {}

# ブラウザ側でまとめて(インスタンスで)描く木。種類ごとに [x, y, z, 高さ, r, g, b] を並べる
TREES = {}


def add_tree(kind, x, y, z, h, col):
    TREES.setdefault(kind, []).append((x, y, z, h, col))


# ---------------------------------------------------------------- 地形

def terrain(name, x0, y0, x1, y1, nx, ny, hfn, colfn, mat='ground', ao=False, skirt=0.0):
    """高さ関数 hfn(x, y) と色関数 colfn(x, y, z, 傾き) から地面を作る"""
    b = Builder(name, ao=ao)
    verts = []
    hs = []
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * j / ny
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx
            z = hfn(x, y)
            verts.append((x, y, z))
            hs.append(z)
    dx = (x1 - x0) / nx
    dy = (y1 - y0) / ny
    W = nx + 1
    # 色は頂点ごと(面の境目で色が段にならない)。傾きは前後左右の差から
    vcol = []
    for j in range(ny + 1):
        for i in range(nx + 1):
            a = j * W + i
            zl = hs[a - 1] if i > 0 else hs[a]
            zr = hs[a + 1] if i < nx else hs[a]
            zd = hs[a - W] if j > 0 else hs[a]
            zu = hs[a + W] if j < ny else hs[a]
            sx = (zr - zl) / (dx * ((i > 0) + (i < nx)))
            sy = (zu - zd) / (dy * ((j > 0) + (j < ny)))
            vx, vy, vz = verts[a]
            vcol.append(colfn(vx, vy, vz, math.sqrt(sx * sx + sy * sy)))
    faces = []
    cols = []
    for j in range(ny):
        for i in range(nx):
            a = j * W + i
            q = (a, a + 1, a + W + 1, a + W)
            faces.append(q)
            cols.append([vcol[k] for k in q])
    b.mesh(verts, faces, mat, (0.5, 0.5, 0.5), smooth=True, colfn=lambda fi, fc: cols[fi])
    if skirt > 0:
        # 縁を下に伸ばして、遠くから見たときのすき間を隠す
        edge = [(i, 0) for i in range(nx + 1)] + [(nx, j) for j in range(ny + 1)] + \
               [(i, ny) for i in range(nx, -1, -1)] + [(0, j) for j in range(ny, -1, -1)]
        for k in range(len(edge) - 1):
            (i0, j0), (i1, j1) = edge[k], edge[k + 1]
            pa = verts[j0 * W + i0]
            pb = verts[j1 * W + i1]
            ca, cb = vcol[j0 * W + i0], vcol[j1 * W + i1]
            b.poly([pa, (pa[0], pa[1], pa[2] - skirt), (pb[0], pb[1], pb[2] - skirt), pb], mat, [ca, ca, cb, cb])
    return b


def fbm(x, y, octaves=5, lac=2.0, gain=0.5, seed=0.0):
    """なめらかな凹凸(フラクタル雑音)。おおよそ -1〜1"""
    amp = 1.0
    f = 1.0
    s = 0.0
    norm = 0.0
    for _ in range(octaves):
        s += amp * noise.noise(Vector((x * f + seed, y * f - seed * 0.7, seed * 0.31)))
        norm += amp
        amp *= gain
        f *= lac
    return s / norm


def ridged(x, y, octaves=5, seed=0.0):
    """尾根の立った山並み。0〜1"""
    amp = 0.5
    f = 1.0
    s = 0.0
    w = 1.0
    for _ in range(octaves):
        n = 1.0 - abs(noise.noise(Vector((x * f + seed, y * f + seed * 1.3, 0.5))))
        n = n * n * w
        w = max(0.0, min(1.0, n * 2))
        s += n * amp
        f *= 2.0
        amp *= 0.5
    return s


# ---------------------------------------------------------------- 木

def tree_conifer(b, x, y, z, h, rng, col=None):
    col = col or hexcol('#2f4a2a')
    tr = h * 0.06
    b.cyl((x, y, z - 0.5), (x, y, z + h * 0.3), tr, tr * 0.7, seg=5, mat='stone',
          col=hexcol('#4a3626'), caps=False, smooth=False)
    tiers = 3
    for k in range(tiers):
        z0 = z + h * (0.2 + 0.25 * k)
        r = h * 0.28 * (1 - k * 0.22)
        c = jitter(col, 0.15, rng)
        _cone(b, x, y, z0, r, h * 0.45, 7, 'foliage', c)


def tree_round(b, x, y, z, h, rng, col=None, trunk='#5a4632'):
    col = col or hexcol('#3e6b2e')
    b.cyl((x, y, z - 0.5), (x, y, z + h * 0.45), h * 0.05, h * 0.035, seg=5, mat='stone',
          col=hexcol(trunk), caps=False, smooth=False)
    r = h * 0.32
    for k in range(3):
        ox = (rng.random() - 0.5) * r * 0.8
        oy = (rng.random() - 0.5) * r * 0.8
        oz = h * 0.62 + (rng.random() - 0.3) * r * 0.5
        blob(b, (x + ox, y + oy, z + oz), r * (0.75 + rng.random() * 0.35), 'foliage', jitter(col, 0.18, rng), rng)


def tree_pine_umbrella(b, x, y, z, h, rng):
    """ローマのカサマツ(高い幹に平たい樹冠)"""
    lean = (rng.random() - 0.5) * h * 0.15
    b.cyl((x, y, z - 0.5), (x + lean, y, z + h * 0.75), h * 0.035, h * 0.025, seg=5, mat='stone',
          col=hexcol('#6b5240'), caps=False, smooth=False)
    cx, cy, cz = x + lean, y, z + h * 0.82
    r = h * 0.45
    prof = [(0.0, -0.05 * h), (r * 0.7, -0.08 * h), (r, 0.0), (r * 0.85, 0.08 * h), (r * 0.4, 0.14 * h), (0.0, 0.15 * h)]
    b.lathe(prof, (cx, cy, cz), seg=9, mat='foliage', col=jitter(hexcol('#3a5a2c'), 0.15, rng), smooth=True)


def tree_cypress(b, x, y, z, h, rng):
    prof = [(0.0, 0.0), (h * 0.09, h * 0.08), (h * 0.12, h * 0.35), (h * 0.08, h * 0.75), (0.0, h)]
    b.lathe(prof, (x, y, z), seg=7, mat='foliage', col=jitter(hexcol('#24402a'), 0.12, rng))


def tree_sakura(b, x, y, z, h, rng):
    b.cyl((x, y, z - 0.5), (x, y, z + h * 0.4), h * 0.06, h * 0.045, seg=5, mat='stone',
          col=hexcol('#4b3a35'), caps=False, smooth=False)
    pinks = ['#f6c6d4', '#f2b4c6', '#fbd8e2', '#efa9bd']
    for k in range(5):
        a = rng.random() * math.tau
        d = rng.random() * h * 0.28
        blob(b, (x + math.cos(a) * d, y + math.sin(a) * d, z + h * (0.62 + rng.random() * 0.2)),
             h * (0.2 + rng.random() * 0.12), 'foliage', jitter(hexcol(rng.choice(pinks)), 0.05, rng), rng)


def _cone(b, x, y, z, r, h, seg, mat, col):
    verts = [(x + math.cos(2 * math.pi * i / seg) * r, y + math.sin(2 * math.pi * i / seg) * r, z) for i in range(seg)]
    verts.append((x, y, z + h))
    faces = [(i, (i + 1) % seg, seg) for i in range(seg)]
    b.mesh(verts, faces, mat, col, smooth=True)
    b.poly([verts[i] for i in reversed(range(seg))], mat, scale(col, 0.6))


def blob(b, c, r, mat, col, rng, sz=0.8):
    """ゆがんだ八面体を細かくした葉のかたまり(低ポリでも丸く見える)"""
    cx, cy, cz = c
    rings = 4
    seg = 6
    verts = [(cx, cy, cz - r * sz)]
    for j in range(1, rings):
        phi = math.pi * j / rings
        for i in range(seg):
            th = 2 * math.pi * i / seg + j * 0.5
            k = r * (0.85 + rng.random() * 0.3)
            verts.append((cx + math.sin(phi) * math.cos(th) * k, cy + math.sin(phi) * math.sin(th) * k,
                          cz - math.cos(phi) * r * sz))
    verts.append((cx, cy, cz + r * sz))
    faces = []
    for i in range(seg):
        faces.append((0, 1 + (i + 1) % seg, 1 + i))
    for j in range(rings - 2):
        for i in range(seg):
            a = 1 + j * seg + i
            bb = 1 + j * seg + (i + 1) % seg
            faces.append((a, bb, bb + seg, a + seg))
    top = len(verts) - 1
    last = 1 + (rings - 2) * seg
    for i in range(seg):
        faces.append((last + i, last + (i + 1) % seg, top))
    b.mesh(verts, faces, mat, col, smooth=True)


# ---------------------------------------------------------------- 町並み


# ---------------------------------------------------------------- 街並みの窓割り
# 建物の壁は 'facade' にして UV(m 単位:u = 壁にそった長さ、v = 地面からの高さ)を持たせる。
# 窓・枠・雨戸・バルコニーはブラウザのシェーダーが FACADE の値から描く。
FACADE_DEFAULT = dict(gf=4.2, fl=3.3, bay=3.3, sill=1.0, ww=1.2, wh=1.9, shut=0, shutCol='#4b5a3e',
                      balc=0, shop=1, lit=0.4, ribbon=0, pediment=0)
FACADE = dict(FACADE_DEFAULT)


def floors_h(h, top=0.9):
    """高さを階の数にそろえる(最上階の上に top m の軒・パラペット)"""
    gf, fl = FACADE['gf'], FACADE['fl']
    n = max(1, round((h - gf) / fl))
    return gf + n * fl + top


def facade_wall(b, a, c, z0, z1, base, col, mat='facade'):
    """a→c の壁(z0〜z1)。base = 窓割りの基準の地面の高さ"""
    bay = FACADE['bay']
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    off = (L % bay) / 2
    b.poly([(a[0], a[1], z0), (c[0], c[1], z0), (c[0], c[1], z1), (a[0], a[1], z1)], mat, col,
           uv=[(-off, z0 - base), (L - off, z0 - base), (L - off, z1 - base), (-off, z1 - base)])


def facade_prism(b, pts, z0, base, top, col, cap='plaster', cap_col=None):
    """反時計回りの平面形 pts の建物(壁に窓割り)"""
    n = len(pts)
    for i in range(n):
        facade_wall(b, pts[i], pts[(i + 1) % n], z0, top, base, col)
    if cap:
        b.poly([(x, y, top) for x, y in pts], cap, cap_col or col)


def facade_box(b, x0, y0, z0, x1, y1, z1, col, base=None, cap='plaster', cap_col=None):
    base = z0 if base is None else base
    facade_prism(b, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, base, z1, col, cap, cap_col)


def roof_clutter(b, pts, z, rng, kind, col, pots=True):
    """屋上の小物:煙突(パリ・ローマ)、給水タンクと塔屋(カイロ・アグラ・SF)"""
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    if kind == 'chimney':
        for _ in range(rng.randint(1, 3)):
            t = rng.random()
            a, c = pts[rng.randrange(len(pts))], pts[rng.randrange(len(pts))]
            x = a[0] + (c[0] - a[0]) * t * 0.6 + (cx - a[0]) * 0.3
            y = a[1] + (c[1] - a[1]) * t * 0.6 + (cy - a[1]) * 0.3
            w, d, hh = 0.7 + rng.random() * 1.6, 0.6 + rng.random() * 0.4, 1.6 + rng.random() * 1.6
            b.aabox(x - w / 2, y - d / 2, z - 1, x + w / 2, y + d / 2, z + hh, 'plaster', jitter(col, 0.06, rng))
            # 素焼きの煙突の先
            for k in range(max(1, int(w / 0.45)) if pots else 0):
                px = x - w / 2 + 0.25 + k * 0.45
                b.cyl((px, y, z + hh), (px, y, z + hh + 0.5), 0.12, seg=6, mat='roof', col=hexcol('#a8603e'))
    elif kind == 'tank':
        for _ in range(rng.randint(0, 2)):
            x = cx + (rng.random() - 0.5) * 6
            y = cy + (rng.random() - 0.5) * 6
            if rng.random() < 0.5:
                b.cyl((x, y, z), (x, y, z + 1.4), 0.6, seg=8, mat='paint', col=jitter(hexcol('#2e2e30'), 0.2, rng))
            else:
                b.aabox(x - 1.5, y - 1.5, z, x + 1.5, y + 1.5, z + 2.6, 'plaster', jitter(col, 0.05, rng))
        # 手すり壁
        n = len(pts)
        for i in range(n):
            a, c = pts[i], pts[(i + 1) % n]
            b.poly([(a[0], a[1], z), (c[0], c[1], z), (c[0], c[1], z + 1.0), (a[0], a[1], z + 1.0)], 'plaster', scale(col, 0.95))


def mansard_roof(b, pts, z, col, rng, wall_col, dormer_edges=(0,), pots=True):
    """パリの屋根:急な下段(屋根窓つき)と、ゆるい上段"""
    n = len(pts)
    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n

    def inset(p, d):
        vx, vy = cx - p[0], cy - p[1]
        l = math.hypot(vx, vy) or 1
        return (p[0] + vx / l * d, p[1] + vy / l * d)
    # 屋根のふちの石の軒(少し張り出す)
    ring0 = [inset(p, -0.35) for p in pts]
    for i in range(n):
        a, c = ring0[i], ring0[(i + 1) % n]
        b.poly([(a[0], a[1], z - 0.35), (c[0], c[1], z - 0.35), (c[0], c[1], z + 0.05), (a[0], a[1], z + 0.05)], 'plaster', scale(wall_col, 1.08))
    b.poly([(p[0], p[1], z + 0.05) for p in ring0], 'plaster', scale(wall_col, 1.05))
    ring1 = [inset(p, 1.5) for p in pts]
    h1 = 3.4
    ring2 = [inset(p, 4.5) for p in pts]
    h2 = 1.6
    for i in range(n):
        a, c = pts[i], pts[(i + 1) % n]
        a1, c1 = ring1[i], ring1[(i + 1) % n]
        a2, c2 = ring2[i], ring2[(i + 1) % n]
        b.poly([(a[0], a[1], z + 0.05), (c[0], c[1], z + 0.05), (c1[0], c1[1], z + h1), (a1[0], a1[1], z + h1)], 'roof', col)
        b.poly([(a1[0], a1[1], z + h1), (c1[0], c1[1], z + h1), (c2[0], c2[1], z + h1 + h2), (a2[0], a2[1], z + h1 + h2)], 'roof', scale(col, 1.08))
        # 屋根窓(ドーマー)を一つおきの柱間に
        L = math.hypot(c[0] - a[0], c[1] - a[1])
        if L < 5 or i not in dormer_edges:
            continue
        ux, uy = (c[0] - a[0]) / L, (c[1] - a[1]) / L
        nx, ny = uy, -ux  # 外向き(反時計回り)
        bay = FACADE['bay']
        off = (L % bay) / 2
        k = 0
        t = off + bay / 2
        while t < L - 1.5:
            if k % 2 == 0 and t > 1.8:
                px, py = a[0] + ux * t - nx * 0.3, a[1] + uy * t - ny * 0.3
                w2, dd = 0.75, 1.3
                z0, z1 = z + 0.75, z + 2.7
                fa = (px - ux * w2, py - uy * w2)
                fc = (px + ux * w2, py + uy * w2)
                ba = (fa[0] - nx * dd, fa[1] - ny * dd)
                bc = (fc[0] - nx * dd, fc[1] - ny * dd)
                # 正面(窓):UV は上の階の窓の位置にあてる
                v0 = FACADE['gf'] + FACADE['sill'] - 0.3
                v1 = FACADE['gf'] + FACADE['sill'] + FACADE['wh'] + 0.25
                b.poly([(fa[0], fa[1], z0), (fc[0], fc[1], z0), (fc[0], fc[1], z1), (fa[0], fa[1], z1)], 'facade', scale(wall_col, 1.05),
                       uv=[(bay / 2 - w2, v0), (bay / 2 + w2, v0), (bay / 2 + w2, v1), (bay / 2 - w2, v1)])
                for s0, s1 in ((fa, ba), (fc, bc)):
                    b.poly([(s0[0], s0[1], z0), (s1[0], s1[1], z0), (s1[0], s1[1], z1), (s0[0], s0[1], z1)], 'roof', col)
                # 小さな切妻屋根
                ra = (fa[0] - ux * 0.12 + nx * 0.1, fa[1] - uy * 0.12 + ny * 0.1)
                rc = (fc[0] + ux * 0.12 + nx * 0.1, fc[1] + uy * 0.12 + ny * 0.1)
                rm = ((ra[0] + rc[0]) / 2, (ra[1] + rc[1]) / 2)
                bm = (rm[0] - nx * (dd + 0.1), rm[1] - ny * (dd + 0.1))
                rab = (ra[0] - nx * (dd + 0.1), ra[1] - ny * (dd + 0.1))
                rcb = (rc[0] - nx * (dd + 0.1), rc[1] - ny * (dd + 0.1))
                b.poly([(ra[0], ra[1], z1), (rm[0], rm[1], z1 + 0.7), (bm[0], bm[1], z1 + 0.7), (rab[0], rab[1], z1)], 'roof', scale(col, 0.9))
                b.poly([(rm[0], rm[1], z1 + 0.7), (rc[0], rc[1], z1), (rcb[0], rcb[1], z1), (bm[0], bm[1], z1 + 0.7)], 'roof', scale(col, 0.9))
                b.poly([(ra[0], ra[1], z1), (rc[0], rc[1], z1), (rm[0], rm[1], z1 + 0.7)], 'plaster', scale(wall_col, 1.05))
            k += 1
            t += bay
    b.poly([(p[0], p[1], z + h1 + h2) for p in ring2], 'roof', scale(col, 1.1))
    # 防火壁の煙突
    roof_clutter(b, ring1, z + h1 + h2, rng, 'chimney', wall_col, pots=pots)


def city_block_buildings(b, x0, y0, x1, y1, rng, hmin, hmax, wall_cols, roof_cols,
                         ground=lambda x, y: 0.0, roof='flat', inset=1.0, lot=(12, 24), mansard=False,
                         detail=True):
    """街区を細長い区画に割って建物を並べる"""
    w = x1 - x0
    d = y1 - y0
    if w < 6 or d < 6:
        return
    # 歩道(縁石の段をつけた石の板)
    gz0 = ground((x0 + x1) / 2, (y0 + y1) / 2)
    b.aabox(x0 - 4.5, y0 - 4.5, gz0 - 1.5, x1 + 4.5, y1 + 4.5, gz0 + 0.16, 'plaster', jitter(hexcol('#9c978e'), 0.04, rng))
    # 外周に沿って建物を並べ、中庭を残す(パリやローマの街区らしく)
    depth = min(14 + rng.random() * 6, min(w, d) / 2)
    lots = []
    for side in range(4):
        if side == 0:
            L, ox, oy, dx, dy = w, x0, y0, 1, 0
        elif side == 1:
            L, ox, oy, dx, dy = d, x1, y0, 0, 1
        elif side == 2:
            L, ox, oy, dx, dy = w, x1, y1, -1, 0
        else:
            L, ox, oy, dx, dy = d, x0, y1, 0, -1
        t = 0
        while t < L - 4:
            lw = min(lot[0] + rng.random() * (lot[1] - lot[0]), L - t)
            lots.append((ox + dx * t, oy + dy * t, dx, dy, lw))
            t += lw
    for (ox, oy, dx, dy, lw) in lots:
        nx, ny = -dy, dx  # 内側
        h = hmin + rng.random() * (hmax - hmin)
        p0 = (ox, oy)
        p1 = (ox + dx * lw, oy + dy * lw)
        p2 = (p1[0] + nx * depth, p1[1] + ny * depth)
        p3 = (ox + nx * depth, oy + ny * depth)
        gz = ground((ox + p2[0]) / 2, (oy + p2[1]) / 2)
        wc = jitter(hexcol(rng.choice(wall_cols)), 0.08, rng)
        rc = jitter(hexcol(rng.choice(roof_cols)), 0.08, rng)
        pts = [p0, p1, p2, p3]
        # 時計回りかどうかを確認
        area = sum(pts[i][0] * pts[(i + 1) % 4][1] - pts[(i + 1) % 4][0] * pts[i][1] for i in range(4))
        street = 0  # 通りに面した辺
        if area < 0:
            pts = list(reversed(pts))
            street = 2
        h = floors_h(h, top=0.0 if mansard else 0.9)
        if mansard:
            facade_prism(b, pts, gz - 4, gz, gz + h, wc, cap=None)
            mansard_roof(b, pts, gz + h, rc, rng, wc, dormer_edges=(street,) if detail else (), pots=detail)
            continue
        facade_prism(b, pts, gz - 4, gz, gz + h, wc, cap=('plaster' if roof == 'flat' else None))
        if roof == 'flat':
            roof_clutter(b, pts, gz + h, rng, 'tank', wc)
            continue
        cx = sum(p[0] for p in pts) / 4
        cy = sum(p[1] for p in pts) / 4
        rh = 2.2 + rng.random() * 1.2

        def out(p, d=0.45):
            vx, vy = p[0] - cx, p[1] - cy
            l = math.hypot(vx, vy) or 1
            return (p[0] + vx / l * d, p[1] + vy / l * d)
        eave = [out(p) for p in pts]  # 軒を張り出す
        top = [(cx + (px - cx) * 0.15, cy + (py - cy) * 0.15) for px, py in pts]
        for i in range(4):
            a, c = eave[i], eave[(i + 1) % 4]
            ta, tc = top[i], top[(i + 1) % 4]
            b.poly([(a[0], a[1], gz + h - 0.15), (c[0], c[1], gz + h - 0.15), (tc[0], tc[1], gz + h + rh), (ta[0], ta[1], gz + h + rh)], 'roof', rc)
            # 軒の裏
            b.poly([(pts[i][0], pts[i][1], gz + h - 0.25), (pts[(i + 1) % 4][0], pts[(i + 1) % 4][1], gz + h - 0.25), (c[0], c[1], gz + h - 0.15), (a[0], a[1], gz + h - 0.15)], 'plaster', scale(wc, 0.7))
        b.poly([(p[0], p[1], gz + h + rh) for p in top], 'roof', rc)
        if rng.random() < 0.6:
            roof_clutter(b, top, gz + h + rh * 0.6, rng, 'chimney', wc, pots=detail)


def _band(b, pts, z0, z1, off, col):
    n = len(pts)
    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n
    for i in range(n):
        a, c = pts[i], pts[(i + 1) % n]
        # 少し外へ
        def o(p):
            vx, vy = p[0] - cx, p[1] - cy
            l = math.hypot(vx, vy) or 1
            return (p[0] + vx / l * off, p[1] + vy / l * off)
        A, C = o(a), o(c)
        b.poly([(A[0], A[1], z0), (C[0], C[1], z0), (C[0], C[1], z1), (A[0], A[1], z1)], 'glass', col)


# ---------------------------------------------------------------- 仕上げ:AO と頂点カラー

def _hemisphere_dirs(n, rng):
    dirs = []
    for i in range(n):
        u = (i + 0.5) / n
        v = (i * 0.618033988749) % 1.0
        r = math.sqrt(u)
        th = 2 * math.pi * v
        dirs.append(Vector((r * math.cos(th), r * math.sin(th), math.sqrt(max(0, 1 - u)))))
    return dirs


def bake_colors(rays=14, seed=7):
    """全オブジェクトの頂点カラーを作る。ao=True のものは環境遮蔽を掛ける。"""
    rng = random.Random(seed)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name in _FACE_COLORS]
    # まとめて 1 本の BVH(すべて世界座標で、オブジェクトは原点に置いてある)
    verts = []
    polys = []
    for o in objs:
        me = o.data
        base = len(verts)
        mw = o.matrix_world
        verts.extend(mw @ v.co for v in me.vertices)
        polys.extend(tuple(base + k for k in p.vertices) for p in me.polygons)
    bvh = BVHTree.FromPolygons(verts, polys, epsilon=0.0) if polys else None
    dirs = _hemisphere_dirs(rays, rng)
    total = 0
    for o in objs:
        me = o.data
        fcol = _FACE_COLORS[o.name]
        nv = len(me.vertices)
        ao = [1.0] * nv
        if o.get('ao') and bvh is not None:
            dist = float(o.get('ao_dist', 12.0))
            mw = o.matrix_world
            nm = mw.to_3x3()
            for vi, v in enumerate(me.vertices):
                n = (nm @ v.normal).normalized()
                p = mw @ v.co + n * 0.05
                t = Vector((1, 0, 0)) if abs(n.x) < 0.9 else Vector((0, 1, 0))
                bx = n.cross(t).normalized()
                by = n.cross(bx)
                occ = 0.0
                for d in dirs:
                    w = bx * d.x + by * d.y + n * d.z
                    hit = bvh.ray_cast(p, w, dist)
                    if hit[0] is not None:
                        occ += 1.0 - (hit[3] / dist) ** 0.5
                ao[vi] = 1.0 - 0.85 * occ / len(dirs)
            total += nv
        col = []
        loops_v = [0] * len(me.loops)
        me.loops.foreach_get('vertex_index', loops_v)
        attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        flat = [0.0] * (len(me.loops) * 4)
        for p in me.polygons:
            c0 = fcol[p.index]
            per = isinstance(c0[0], (tuple, list))  # 角ごとの色
            for n_, li in enumerate(p.loop_indices):
                c = c0[n_] if per else c0
                a = ao[loops_v[li]]
                k = li * 4
                flat[k] = c[0] * a
                flat[k + 1] = c[1] * a
                flat[k + 2] = c[2] * a
                flat[k + 3] = 1.0
        attr.data.foreach_set('color', flat)
        me.color_attributes.active_color = attr
    return total


# ---------------------------------------------------------------- 書き出し

def to_three(p):
    """Blender(Z 上)→ three.js(Y 上)"""
    return [round(p[0], 2), round(p[2], 2), round(-p[1], 2)]


def reset():
    FACADE.clear()
    FACADE.update(FACADE_DEFAULT)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _FACE_COLORS.clear()
    TREES.clear()


def export_glb(path):
    import addon_utils
    addon_utils.enable('io_scene_gltf2', default_set=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_yup=True, export_cameras=False, export_lights=False,
        export_extras=False, export_vertex_color='ACTIVE',
        export_normals=True, export_tangents=False, export_texcoords=True,
    )


def render_thumb(path, cam_pos, cam_target, sun_dir, size=(640, 360), sun_col='#fff4e0', sun_strength=4.0,
                 lens=32, samples=32, sky_strength=0.45, air=1.0, dust=1.0, exposure=-1.4, water=(), **_):
    """Cycles で 1 枚だけ描く(メニューの絵に使う)。空は物理的な大気(多重散乱)"""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 88
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.exposure = exposure
    looks = [i.identifier for i in sc.view_settings.bl_rna.properties['look'].enum_items]
    for want in ('AgX - Medium High Contrast', 'Medium High Contrast'):
        if want in looks:
            sc.view_settings.look = want
            break
    # 夜の発光は絵では弱める
    for m in bpy.data.materials:
        p = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
        if p and p.inputs['Emission Strength'].default_value > 0:
            p.inputs['Emission Strength'].default_value *= 0.15
    # インスタンスの木も絵には入れる(カメラの近くだけ)
    if TREES:
        tb = Builder('thumb_trees', ao=False)
        rng = random.Random(3)
        cp = Vector(cam_pos)
        for kind, items in TREES.items():
            for (x, y, z, h, c) in items:
                if (Vector((x, y, z)) - cp).length > 3500:
                    continue
                if kind == 'conifer':
                    tree_conifer(tb, x, y, z, h, rng, col=c)
                elif kind == 'cypress':
                    tree_cypress(tb, x, y, z, h, rng)
                elif kind == 'umbrella':
                    tree_pine_umbrella(tb, x, y, z, h, rng)
                elif kind == 'palm':
                    tree_round(tb, x, y, z, h, rng, col=c)
                else:
                    tree_round(tb, x, y, z, h, rng, col=c)
        ob = tb.build()
        if ob:
            me = ob.data
            attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
            flat = []
            fc = _FACE_COLORS[ob.name]
            for p in me.polygons:
                for _ in p.loop_indices:
                    flat += [*fc[p.index], 1.0]
            attr.data.foreach_set('color', flat)
    # 水面(ブラウザでは波の立つ水。絵では鏡のような面)
    for i, wd in enumerate(water):
        cx, cy, cz = wd['center']
        sx, sy = wd['size']
        me = bpy.data.meshes.new(f'water{i}')
        me.from_pydata([(cx - sx / 2, cy - sy / 2, cz), (cx + sx / 2, cy - sy / 2, cz), (cx + sx / 2, cy + sy / 2, cz),
                        (cx - sx / 2, cy + sy / 2, cz)], [], [(0, 1, 2, 3)])
        m = bpy.data.materials.new(f'water{i}')
        p = m.node_tree.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value = (*hexcol(wd['color']), 1)
        p.inputs['Roughness'].default_value = 0.04
        p.inputs['Specular IOR Level'].default_value = 0.8
        me.materials.append(m)
        ob = bpy.data.objects.new(f'water{i}', me)
        sc.collection.objects.link(ob)
    d = Vector(sun_dir).normalized()
    w = bpy.data.worlds.new('w')
    sc.world = w
    nt = w.node_tree
    bg = nt.nodes.get('Background')
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_elevation = math.asin(max(-0.1, min(1.0, d.z)))
    sky.sun_rotation = math.atan2(d.x, d.y)
    sky.air_density = air
    sky.aerosol_density = dust
    sky.sun_disc = True
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = sky_strength
    ld = bpy.data.lights.new('sun', 'SUN')
    ld.energy = sun_strength
    ld.color = hexcol(sun_col)
    ld.angle = math.radians(0.8)
    lo = bpy.data.objects.new('sun', ld)
    sc.collection.objects.link(lo)
    lo.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    cd = bpy.data.cameras.new('cam')
    cd.lens = lens
    cd.clip_end = 120000
    co = bpy.data.objects.new('cam', cd)
    sc.collection.objects.link(co)
    co.location = cam_pos
    co.rotation_euler = (Vector(cam_target) - Vector(cam_pos)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- 飛ぶ道の点検

def _catmull_centripetal(P, n=24):
    """three.js の CatmullRomCurve3('centripetal')と同じ曲線を、区間ごとに n 点ずつ"""
    out = []
    m = len(P)
    for i in range(m - 1):
        p0 = P[i - 1] if i > 0 else tuple(2 * a - b for a, b in zip(P[0], P[1]))
        p1, p2 = P[i], P[i + 1]
        p3 = P[i + 2] if i + 2 < m else tuple(2 * a - b for a, b in zip(P[-1], P[-2]))
        d0 = max(1e-4, math.dist(p0, p1) ** 0.5)
        d1 = max(1e-4, math.dist(p1, p2) ** 0.5)
        d2 = max(1e-4, math.dist(p2, p3) ** 0.5)
        for k in range(n):
            t = k / n
            res = []
            for j in range(3):
                x0, x1, x2, x3 = p0[j], p1[j], p2[j], p3[j]
                t1 = (x1 - x0) / d0 - (x2 - x0) / (d0 + d1) + (x2 - x1) / d1
                t2 = (x2 - x1) / d1 - (x3 - x1) / (d1 + d2) + (x3 - x2) / d2
                t1 *= d1
                t2 *= d1
                c0, c1 = x1, t1
                c2 = -3 * x1 + 3 * x2 - 2 * t1 - t2
                c3 = 2 * x1 - 2 * x2 + t1 + t2
                res.append(c0 + c1 * t + c2 * t * t + c3 * t * t * t)
            out.append((i, t, tuple(res)))
    return out


def lift_path(keys, hfn, clear=14.0, name=''):
    """カメラの道が地面にもぐらないよう、もぐる区間の両端の点を持ち上げる(何回か繰り返す)"""
    keys = [list(k) for k in keys]
    for it in range(40):
        P = [tuple(k[0]) for k in keys]
        worst = None
        for (i, t, p) in _catmull_centripetal(P):
            g = max(hfn(p[0] + ox, p[1] + oy) for ox in (-15, 0, 15) for oy in (-15, 0, 15))
            lack = g + clear - p[2]
            if lack > 0 and (worst is None or lack > worst[0]):
                worst = (lack, i, t)
        if worst is None:
            break
        lack, i, t = worst
        for j, w in ((i, 1 - t), (i + 1, t)):
            p = keys[j][0]
            keys[j][0] = (p[0], p[1], p[2] + lack * (0.6 + w) + 1.0)
    print(f'[{name}] 飛ぶ道の点検: {it} 回なおした', flush=True)
    return [tuple(k) for k in keys]
