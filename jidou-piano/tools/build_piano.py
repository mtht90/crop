"""コンサートグランドピアノの形を作る。  python tools/build_piano.py <出力フォルダ>
寸法の単位は cm。座標はアプリと同じ(鍵盤の表面が y=0、手前の端が z=0、奥が -z)。d = -z は奥行き。"""
import json, math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely import affinity

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
B = lambda x, y, z: Vector((x, -z, y))  # アプリの座標 → Blender の座標
GROUP = {}
MATS = {}
smooth = lambda t: (lambda u: u * u * (3 - 2 * u))(min(1, max(0, t)))
lerp = lambda a, b, t: a + (b - a) * t


def mat(n):
    if n not in MATS:
        m = MATS[n] = bpy.data.materials.new(n)
        c = dict(ivory=(.9, .87, .8), ebony=(.01, .01, .01), lacquer=(.005, .005, .005), plate=(.6, .42, .16), brass=(.8, .6, .25), copper=(.6, .3, .15), steel=(.7, .7, .7), spruce=(.7, .48, .25), maple=(.6, .42, .24), feltred=(.35, .02, .04), feltwhite=(.8, .78, .7), keywood=(.72, .55, .34), leather=(.015, .013, .013), dark=(.02, .018, .016), rubber=(.02, .02, .02), gilt=(.8, .6, .25), floor=(.3, .2, .1)).get(n, (.5, .5, .5))
        m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1)
    return MATS[n]


def obj(name, me, material, group, angle=35):
    me.materials.clear(); me.materials.append(mat(material))
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(angle))
    GROUP.setdefault(group, []).append(o)
    return o


def from_bm(name, bm, material, group, angle=35):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    return obj(name, me, material, group, angle)


def poly(name, shape, y0, y1, material, group, bevel=.2, seg=3, angle=40):
    """上から見た形(x, d)を y0〜y1 の厚みにする"""
    for i, p in enumerate(getattr(shape, 'geoms', [shape])):
        if p.area < .5: continue
        c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'
        for ring in [p.exterior, *p.interiors]:
            pts = list(ring.coords)[:-1]
            s = c.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = True
            for q, (x, d) in zip(s.points, pts): q.co = (x, d, 0, 1)
        c.extrude = (y1 - y0) / 2 - bevel; c.bevel_depth = bevel; c.offset = -bevel; c.bevel_resolution = seg - 1
        t = bpy.data.objects.new('t', c); bpy.context.collection.objects.link(t)
        me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t)
        me.transform(Matrix.Translation((0, 0, (y0 + y1) / 2)))
        o = obj(f'{name}{i}', me, material, group, angle)
        m = o.modifiers.new('w', 'WELD'); m.merge_threshold = .002
    return o


def rbox(name, x0, x1, y0, y1, z0, z1, material, group, bevel=.3, seg=3, taper=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = B(lerp(x0, x1, v.co.x + .5), lerp(y0, y1, v.co.z + .5), lerp(z0, z1, .5 - v.co.y))
    if taper: taper(bm)
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=.5, affect='EDGES', clamp_overlap=True)
    return from_bm(name, bm, material, group)


def tube(bm, pts, r, n=6, caps=True):
    """折れ線にそった丸い棒"""
    pts = [Vector(p) for p in pts]
    rings = []
    for i, p in enumerate(pts):
        t = ((pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])).normalized()
        a = t.cross(Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((1, 0, 0))).normalized(); b = t.cross(a)
        rr = r[i] if isinstance(r, (list, tuple)) else r
        rings.append([bm.verts.new(p + (a * math.cos(k * 2 * math.pi / n) + b * math.sin(k * 2 * math.pi / n)) * rr) for k in range(n)])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(n): bm.faces.new((r0[k], r1[k], r1[(k + 1) % n], r0[(k + 1) % n]))
    if caps:
        bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1])


def lathe(name, prof, cx, cz, material, group, n=40, axis='y'):
    """(半径, 高さ) の線を回した形"""
    bm = bmesh.new(); rings = []
    for r, y in prof:
        rings.append([bm.verts.new(B(cx + r * math.cos(k * 2 * math.pi / n), y, cz + r * math.sin(k * 2 * math.pi / n)) if axis == 'y' else B(cx + y, r[1] if 0 else r * math.cos(k * 2 * math.pi / n), cz + r * math.sin(k * 2 * math.pi / n))) for k in range(n)])
    for a, b in zip(rings, rings[1:]):
        for k in range(n): bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bm(name, bm, material, group, 30)


def loft(name, sections, material, group, angle=35, closed=False):
    """同じ点の数の断面をつないだ形"""
    bm = bmesh.new(); rr = [[bm.verts.new(p) for p in s] for s in sections]
    n = len(rr[0])
    for a, b in zip(rr, rr[1:] + ([rr[0]] if closed else [])):
        for k in range(n): bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]))
    if not closed:
        bm.faces.new(rr[0]); bm.faces.new(rr[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bm(name, bm, material, group, angle)


def bez(p0, p1, p2, p3, n):
    t = np.linspace(0, 1, n)[:, None]; p0, p1, p2, p3 = map(np.array, (p0, p1, p2, p3))
    return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3


def text(name, s, size, material, group, matrix, extrude=.02, font=None, space=1.1):
    c = bpy.data.curves.new(name, 'FONT'); c.body = s; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = extrude; c.space_character = space; c.resolution_u = 6
    if font: c.font = bpy.data.fonts.load(font)
    t = bpy.data.objects.new('t', c); bpy.context.collection.objects.link(t)
    me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t)
    me.transform(matrix)
    return obj(name, me, material, group, 30)


FONT = os.environ.get('LOGO_FONT')
HALF = 52 * 2.35 / 2
W = 78.5; RT = 8.5; IN = W - RT          # 外側の半分の幅、側板の厚み
TOPY, BOT, FLOOR = 25.0, -14.0, -74.0
STR = 17.0                                # 弦の高さ

# ---------------------------------------------------------------- 側板
right = np.concatenate([[(W, -3.2)], [(W, d) for d in np.linspace(0, 58, 30)], bez((W, 58), (W, 108), (36, 116), (15, 172), 40)[1:], bez((15, 172), (4, 200), (8, 226), (-3, 250), 24)[1:], bez((-3, 250), (-11, 267), (-25, 272), (-42, 272), 18)[1:], bez((-42, 272), (-66, 272), (-W, 268), (-W, 246), 24)[1:]])
path = np.concatenate([right, [(-W, d) for d in np.linspace(236, 60, 14)], [(-W, d) for d in np.linspace(58, 0, 30)], [(-W, -3.2)]])
outer = Polygon(path)
tan = np.gradient(path, axis=0); tan[0] = tan[1] = (0, 1); tan[-1] = tan[-2] = (0, -1)
nrm = np.stack([-tan[:, 1], tan[:, 0]], 1); nrm /= np.linalg.norm(nrm, axis=1)[:, None]
thick = lambda d: lerp(RT, 6.6, smooth((d - 20) / 60))
ipath = np.array([p + n * thick(p[1]) for p, n in zip(path, nrm)])
top = lambda d: 2.7 + (TOPY - 2.7) * smooth((d - 4.5) / 23) ** .92


def rim_section(p, n, th, t):
    r = .55; s = []
    prof = [(0, BOT + .5), (.5, BOT), (th - .5, BOT), (th, BOT + .5)]
    prof += [(th - r + r * math.cos(a), t - r + r * math.sin(a)) for a in np.linspace(0, math.pi / 2, 5)]
    prof += [(r - r * math.sin(a), t - r + r * math.cos(a)) for a in np.linspace(0, math.pi / 2, 5)]
    return [B(p[0] + n[0] * u, y, -(p[1] + n[1] * u)) for u, y in prof]


secs = [rim_section(p, n, thick(p[1]), top(p[1])) for p, n in zip(path, nrm)]
# 腕木の手前の端を丸める
for end, k in ((0, 1), (len(secs) - 1, -1)):
    c = sum((Vector(v) for v in secs[end]), Vector()) / len(secs[end])
    cap = []
    for f, push in ((.985, .28), (.95, .5), (.90, .6)):
        cap.append([c + (Vector(v) - c) * f + B(0, 0, push) for v in secs[end]])
    if k == 1: secs = cap[::-1] + secs
    else: secs = secs + cap
loft('rim', secs, 'lacquer', 'body')
inner = Polygon(ipath).buffer(0)
well = box(-IN, -5, IN, 21)

# ---------------------------------------------------------------- 鍵盤のまわり
rbox('keyslip', -IN + .05, IN - .05, -8, -.75, .55, 2.75, 'lacquer', 'body', .5, 4)
rbox('keybed', -IN + .02, IN - .02, BOT, -8.02, -44, 2.9, 'lacquer', 'body', .4, 3)
rbox('keyframe', -HALF - .1, HALF + .1, -8, -3.4, -30, .3, 'dark', 'body', 0)
rbox('backrailcloth', -HALF - .1, HALF + .1, -3.4, -3.15, -2.6, -.2, 'feltred', 'body', .08, 2)
for s in (-1, 1):
    a, b = sorted((s * (HALF + .18), s * (IN - .04)))
    def slope(bm):
        for v in bm.verts:
            if v.co.z > 0 and v.co.y < 5: v.co.z -= .35
    rbox('keyblock', a, b, -8, 1.35, -15.2, .5, 'lacquer', 'body', .42, 5, slope)
    lathe('blockscrew', [(.01, 1.5), (.42, 1.5), (.5, 1.42), (.5, 1.2)], s * (HALF + 4.4), -10.5, 'brass', 'body', 20)
# 鍵盤蓋(開いた状態)。鏡のように映る平らな面はアプリの側で重ねる
prof = [(-15.05, 1.75), (-15.0, 2.1), (-16.05, 12.4), (-16.3, 13.3), (-16.9, 13.95), (-17.8, 14.1), (-18.6, 13.7), (-18.9, 12.8), (-18.1, 2.2), (-17.6, 1.6), (-15.4, 1.55)]
loft('fallboard', [[B(x, y, z) for z, y in prof] for x in (-HALF - .05, HALF + .05)], 'lacquer', 'body', 50)
for s in (-1, 1):
    a, b = sorted((s * (HALF + .12), s * (IN - .04)))
    rbox('fallend', a, b, 1.2, 14.0, -19, -15.4, 'lacquer', 'body', .7, 5)
rbox('namefelt', -HALF, HALF, 1.28, 1.72, -15.6, -14.95, 'feltred', 'body', .1, 2)
rbox('stretcher', -IN + .02, IN - .02, 2, 16.2, -22.6, -19.1, 'lacquer', 'body', .5, 4)
rbox('cavity', -IN, IN, -8, 1.0, -84, -44, 'dark', 'body', 0)
rbox('cavityfront', -IN, IN, 1.0, 13, -44, -42.6, 'dark', 'body', 0)
rbox('cavityback', -IN - 1, IN + 1, 1.0, 11, -84, -82.8, 'dark', 'body', 0)

# ---------------------------------------------------------------- 弦の並び
SEC = [0, 20, 40, 56, 71, 88]
STRIKE = 62.0
GAPW = 2.7
pitchw = (2 * 60.6 - GAPW * (len(SEC) - 2)) / 87
notes = []
for i in range(88):
    sec = max(k for k in range(5) if i >= SEC[k])
    x = -60.6 + i * pitchw + sec * GAPW
    if i < 20:
        L = lerp(201, 140, i / 19); slope = lerp(.168, .178, i / 19); ratio = .12
    else:
        L = 5.2 * 2 ** ((87 - i) * .90 / 12); ratio = lerp(.115, .07, (i - 20) / 67)
        slope = -.17 * max(0, (62 - i) / 42) ** 1.15 + .02 * smooth((i - 62) / 25)
    da = STRIKE - L * ratio
    xa = x - slope * (STRIKE - da)
    at = (lambda x=x, s=slope: lambda d: x + s * (d - STRIKE))()
    db = da + L * .985
    hit = 12 if i < 20 else lerp(11, 4.5, (i - 20) / 67)
    notes.append(dict(i=i, sec=sec, x=x, slope=slope, da=da, db=db, dh=db + hit, at=at, L=L, n=1 if i < 8 else 2 if i < 20 else 3, bass=i < 20))
OVER = 3.4  # 低音の弦は、中音の弦の上を交差して通る
ystr = lambda n, d: STR + (OVER * smooth((d - n['da']) / (n['db'] - n['da'])) if n['bass'] else 0)

bm_s, bm_c, bm_p, bm_coil, bm_ag, bm_bp, bm_hp = (bmesh.new() for _ in range(7))
bars = []
rng = np.random.default_rng(1)
for n in notes:
    cnt = n['n']; gap = {1: 0, 2: .5, 3: .34}[cnt]
    r = lerp(.24, .13, n['i'] / 19) if n['bass'] else lerp(.055, .042, (n['i'] - 20) / 67)
    for k in range(cnt):
        o = (k - (cnt - 1) / 2) * gap
        X = lambda d: n['at'](d) + o
        row = (k + (n['i'] % 2) * .5) * (3.1 if cnt == 3 else 4.2)
        dp = min(n['da'] - 5.5, 40) - row - (0 if n['i'] > 40 else 0)
        dp = max(25.6, dp) if cnt < 3 else dp
        xp = n['at'](n['da']) + o + (k - (cnt - 1) / 2) * .22
        ya, yb = STR, ystr(n, n['db'])
        # 駒の上でわずかに折れ、鉄骨のピンまで続く
        front = [B(xp + .3, STR + .55, -dp), B(X(n['da']), ya, -n['da'])]
        main = [B(X(n['da']), ya, -n['da'])] + [B(X(d), ystr(n, d), -d) for d in np.linspace(n['da'], n['db'], 6 if n['bass'] else 2)[1:]]
        back = [B(X(n['db']), yb, -n['db']), B(X(n['dh']), yb - .9, -n['dh'])]
        if n['bass']:
            tube(bm_s, front, .055, 5); tube(bm_s, back, .055, 5)
            a, b = main[0], main[-1]
            tube(bm_s, [main[0], main[0].lerp(main[1], .05)], .05, 5)
            main[0] = main[0].lerp(main[1], .05); main[-1] = main[-1].lerp(main[-2], .06)
            tube(bm_c, main, r, 8); tube(bm_s, [main[-1], b], .05, 5)
        else:
            tube(bm_s, front, r, 5); tube(bm_s, main, r, 5); tube(bm_s, back, r, 5)
        # チューニングピン(四角い頭)と、巻きついた弦
        base = B(xp, 15.6, -dp); lean = B(0, 1, .07).normalized()
        tube(bm_p, [base, base + lean * 4.3, base + lean * 4.45], [.35, .35, .30], 10)
        a = rng.uniform(0, 1.5)
        sq = [base + lean * 4.4 + Matrix.Rotation(a + q * math.pi / 2, 3, lean) @ Vector((.33, 0, 0)) for q in range(4)]
        lo = [bm_p.verts.new(v) for v in sq]; hi = [bm_p.verts.new(v + lean * 1.5 - (v - base - lean * 4.4) * .15) for v in sq]
        for q in range(4): bm_p.faces.new((lo[q], lo[(q + 1) % 4], hi[(q + 1) % 4], hi[q]))
        bm_p.faces.new(hi)
        coil = [base + lean * (1.65 + .1 * t / 6.28) + Matrix.Rotation(t, 3, lean) @ Vector((.41, 0, 0)) for t in np.linspace(0, 6.28 * 3.4, 30)]
        tube(bm_coil, coil, .055, 4)
        for d, s in ((n['db'] - .8, .12), (n['db'] + .9, -.12)):
            tube(bm_bp, [B(X(d) + s, ystr(n, n['db']) - .5, -d), B(X(d) + s * 1.4, ystr(n, n['db']) + .28, -d)], .075, 5)
        tube(bm_hp, [B(X(n['dh']), yb - 2.2, -n['dh']), B(X(n['dh']) - n['slope'] * .3, yb - .35, -n['dh'] + -.12)], .16, 6)
    if n['i'] < 56:  # アグラフ(弦を通す真ちゅうの金具)
        w = .42 + gap * (cnt - 1) / 2 + .12; xa = n['at'](n['da'])
        s = [(-w, 15), (w, 15), (w, 17.1), (w * .8, 17.75), (-w * .8, 17.75), (-w, 17.1)]
        f = [[bm_ag.verts.new(B(xa + u, v, -n['da'] + e)) for u, v in s] for e in (-.32, .32)]
        for k in range(6): bm_ag.faces.new((f[0][k], f[1][k], f[1][(k + 1) % 6], f[0][(k + 1) % 6]))
        bm_ag.faces.new(f[0]); bm_ag.faces.new(f[1][::-1])
for bm in (bm_ag, bm_p): bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
from_bm('strings', bm_s, 'steel', 'wires', 180); from_bm('wound', bm_c, 'copper', 'wires', 180)
from_bm('pins', bm_p, 'steel', 'wires', 40); from_bm('coils', bm_coil, 'steel', 'wires', 180)
from_bm('agraffes', bm_ag, 'brass', 'wires', 30); from_bm('bridgepins', bm_bp, 'steel', 'wires', 60); from_bm('hitchpins', bm_hp, 'steel', 'wires', 60)

# ---------------------------------------------------------------- 鉄骨
inner_in = inner.buffer(-.9)
front_edge = 23.4
ten = [n for n in notes if not n['bass']]; bas = [n for n in notes if n['bass']]
open_t = Polygon([(ten[0]['at'](56) - 1.0, 56)] + [(n['at'](n['dh']) - (1.6 if n['i'] < 24 else 0), n['dh'] - 2.4) for n in ten] + [(ten[-1]['at'](58) + 1.4, 58)] + [(n['at'](n['da']) + (.9 if n is ten[-1] else 0), n['da'] + 1.7) for n in ten[::-1]])
open_b = Polygon([(bas[0]['at'](n0) - 1.6, n0) for n0 in (bas[0]['da'] + 1.7, 252)] + [(n['at'](n['dh']) + 1.0, n['dh'] - 2.2) for n in bas] + [(bas[-1]['at'](bas[-1]['da']) + .9, bas[-1]['da'] + 1.7)])
gapline = LineString([(n['at'](n['dh']), n['dh']) for n in ten])
# 低音の弦と左の側板のあいだ、尾の部分にも響板が見える
side = Polygon([(-68, 48), (-62.6, 48), (bas[0]['at'](150) - 5, 150), (bas[0]['at'](236) - 5, 236), (-52, 254), (-66, 244)]).buffer(-2).buffer(1.2)
opening = unary_union([open_t.buffer(.6), open_b.buffer(.6), side])
struts, strut_line = [], []
for a, b in ((19, 20), (39, 40), (55, 56), (70, 71)):
    na, nb = notes[a], notes[b]
    n = nb
    f = lambda d, na=na, nb=nb, a=a: ((na['at'](STRIKE) + nb['at'](STRIKE)) / 2) + (nb['slope'] if a == 19 else (na['slope'] + nb['slope']) / 2) * (d - STRIKE) - (1.0 * smooth((d - 70) / 80) if a == 19 else 0)
    d1 = max(na['dh'] if not na['bass'] else 0, nb['dh']) + 5
    strut_line.append((f, d1, a)); struts.append(LineString([(f(33), 33), (f(d1), d1)]).buffer(.95, cap_style=2))
plate = inner_in.intersection(box(-90, front_edge, 90, 300)).difference(opening)
holes = []
for f, d in ((.5, 0),):
    for i in (28, 34, 41, 49):  # 縁の広いところに開いた丸い穴
        n = notes[i]; h = np.array((n['at'](n['dh']), n['dh']))
        q = inner_in.exterior.interpolate(inner_in.exterior.project(Point(h + (30, 0)))); q = np.array((q.x, q.y))
        w = np.linalg.norm(q - h); r = min(5.2, w / 2 - 3.0)
        if r > 1.6: holes.append(Point((h + q) / 2).buffer(r, 24)); bars.append(((h + q) / 2, r))
plate = plate.difference(unary_union(holes)) if holes else plate
plate = plate.buffer(-.7).buffer(1.2).buffer(-.5)
poly('plate', plate.difference(box(-90, 0, 90, 45)), 13.4, 15.2, 'plate', 'plate', .35, 4)
poly('pinfield', plate.intersection(box(-90, 0, 90, 45.05)), 13.4, 15.7, 'plate', 'plate', .3, 4)
for c, r in bars:
    ring = Point(c).buffer(r + .9, 32).difference(Point(c).buffer(r - .05, 32)); poly('holering', ring, 14.8, 16.0, 'plate', 'plate', .35, 3)
edge = unary_union([g.exterior for g in getattr(plate, 'geoms', [plate])]).buffer(.75).intersection(plate.buffer(.01)).difference(box(-90, 0, 90, 52)); poly('platelip', edge, 14.6, 16.4, 'plate', 'plate', .34, 4)
for f, d1, a in strut_line:
    ds = np.linspace(27, d1, 36); S = []
    for d in ds:
        h = 21.4 * 1.0 if a != 19 else lerp(21.4, 16.6, smooth((d - 72) / 45))
        h = lerp(16.2, h, smooth((d - 27) / 14)) if d < 60 else lerp(15.8, h, smooth((d1 - d) / 24))
        w = .95 + .35 * (1 - smooth((d - 27) / 10)) + .5 * (1 - smooth((d1 - d) / 12))
        lo = 13.6
        pr = [(-w, lo), (w, lo), (w * .92, h - .9), (w * .72, h - .3), (w * .3, h), (-w * .3, h), (-w * .72, h - .3), (-w * .92, h - .9)]
        S.append([B(f(d) + u, v, -d) for u, v in pr])
    loft('strut', S, 'plate', 'plate', 50)
# 高音側で弦を押さえる横棒(カポダストロ)と、アグラフの土台
for lo, hi, y, r in ((56, 70, 18.2, 1.05), (71, 87, 18.2, 1.05), (0, 19, 15.4, .9), (20, 39, 15.4, .9), (40, 55, 15.4, .9)):
    bm = bmesh.new(); pts = [B(n['at'](n['da']), y, -n['da']) for n in notes[lo:hi + 1]]
    pts = [pts[0] - (pts[1] - pts[0]).normalized() * 1.3] + pts + [pts[-1] + (pts[-1] - pts[-2]).normalized() * 1.3]
    tube(bm, pts, r, 16); from_bm('bar', bm, 'plate', 'plate', 50)
# 低音の弦を留める、一段高い台
hl = [(n['at'](n['dh']), n['dh']) for n in bas]
poly('bassriser', LineString([(hl[0][0] - 3, hl[0][1] + 1)] + hl + [(hl[-1][0] + 2, hl[-1][1] - 2)]).buffer(2.3), 14.6, 18.3, 'plate', 'plate', .6, 4)
m = Matrix.Translation(B(35, 15.72, -30.5)) @ Matrix.Rotation(0, 4, 'Z')
# 鋳物の浮き出し文字
q = notes[33]; dd = (q['dh'] + 4)
text('platename', 'CONCERT GRAND', 2.1, 'plate', 'plate', Matrix.Translation(B(48, 15.3, -96)) @ Matrix.Rotation(math.radians(-52), 4, 'Z'), .12, FONT)
for n0 in np.linspace(0, 1, 17):  # 縁のボルト
    p = inner_in.exterior.interpolate(lerp(.0, .97, n0), normalized=True)
    if p.y < 60: continue
    c = np.array((p.x, p.y)); v = np.array((-20, 130)) - c; c = c + v / np.linalg.norm(v) * 3.0
    lathe('bolt', [(1.05, 15.0), (1.05, 15.5), (.95, 15.65), (.62, 15.7), (.58, 16.3), (.45, 16.42), (.01, 16.42)], c[0], -c[1], 'plate', 'plate', 12)

# ---------------------------------------------------------------- 響板と駒
poly('soundboard', inner.intersection(box(-90, 84, 90, 300)), 10.6, 11.6, 'spruce', 'board', .02, 1)
def bridge(ns, y1, w, name):
    pts = [(n['at'](n['db']), n['db']) for n in ns]
    a, b = np.array(pts[0]), np.array(pts[1]); pts = [tuple(a - (b - a) / np.linalg.norm(b - a) * 4)] + pts
    a, b = np.array(pts[-1]), np.array(pts[-2]); pts += [tuple(a - (b - a) / np.linalg.norm(b - a) * 2.5)]
    ln = LineString(pts)
    poly(name, ln.buffer(w), 11.5, y1 - 1.6, 'maple', 'board', .15, 2); poly(name + 'cap', ln.buffer(w - .25), y1 - 1.7, y1, 'maple', 'board', .15, 2)
bridge([n for n in ten if n['i'] < 71], STR - .1, 1.7, 'bridge'); bridge([n for n in ten if n['i'] >= 71], STR - .1, 1.4, 'bridge2'); bridge(bas, STR + OVER - .1, 1.9, 'bassbridge')

# ---------------------------------------------------------------- 大屋根
HINGE = 46.0; ANG = math.radians(37)
lid_all = outer.buffer(1.1, join_style=1)
main_lid = lid_all.intersection(box(-90, HINGE + .15, 90, 300)); flap = lid_all.intersection(box(-90, -10, 90, HINGE - .15))
flap = affinity.scale(flap, 1, -1, origin=(0, HINGE))  # 手前の蓋は奥へ折り返して重ねる
l1 = poly('lid', main_lid, 0, 2.1, 'lacquer', 'lid', .35, 4); l2 = poly('lidflap', flap, 2.25, 4.35, 'lacquer', 'lid', .35, 4)
bm = bmesh.new()
for a in range(-70, 78, 1):
    tube(bm, [B(a + .04, 2.2, -HINGE + .1), B(a + .96, 2.2, -HINGE + .1)], .32, 8)
l3 = from_bm('fronthinge', bm, 'brass', 'lid', 40)
extra = [l1, l2, l3]
for d in (92, 168, 226): extra.append(rbox('lidhinge', -W + 1, -W + 6, -.12, .06, -d - 4.5, -d + 4.5, 'brass', 'lid', .04, 1))
r0 = 146.0
extra.append(rbox('propcup', r0 - W - 4.4, r0 - W + 1.4, -.5, .02, -74.5, -69.5, 'brass', 'lid', .15, 2))
piv = B(-W - .6, TOPY + .15, 0)
R = Matrix.Translation(piv) @ Matrix.Rotation(-ANG, 4, 'Y') @ Matrix.Translation(-B(-W - .6, 0, 0))
for o in extra: o.data.transform(R)
tip = R @ B(r0 - W - 1.5, -.3, -72)
bm = bmesh.new(); foot = B(IN - 1.6, 21.5, -72)
tube(bm, [foot, foot.lerp(tip, .02), foot.lerp(tip, .5), foot.lerp(tip, .985), tip], [1.0, 1.25, 1.35, 1.15, .6], 20); from_bm('prop', bm, 'lacquer', 'lid', 60)
bm = bmesh.new(); tube(bm, [foot.lerp(tip, .47), foot.lerp(tip, .53)], 1.48, 20); tube(bm, [foot + Vector((0, -2.2, -.5)), foot + Vector((0, 2.2, -.5))], .9, 16); from_bm('propbrass', bm, 'brass', 'lid', 50)

# ---------------------------------------------------------------- 脚・ペダル
def leg(cx, cz):
    rbox('legblock', cx - 8.5, cx + 8.5, BOT - 5, BOT + .2, cz - 8.5, cz + 8.5, 'lacquer', 'stand', .7, 4)
    S = []
    for y, w in ((-19, 6.9), (-20.5, 6.9), (-21.2, 6.2), (-22.5, 6.6), (-40, 5.7), (-56, 4.6), (-59, 4.45), (-59.6, 5.1), (-61.5, 5.1), (-62.1, 4.5)):
        c = w * .28; q = [(w, -w + c), (w, w - c), (w - c, w), (-w + c, w), (-w, w - c), (-w, -w + c), (-w + c, -w), (w - c, -w)]
        S.append([B(cx + u, y, cz + v) for u, v in q])
    loft('leg', S, 'lacquer', 'stand', 20)
    lathe('ferrule', [(4.3, -62.0), (4.4, -62.4), (4.4, -64), (3.4, -64.6), (2.2, -65), (2.2, -67)], cx, cz, 'brass', 'stand')
    for s in (-1, 1):
        lathe('wheel', [(.01, -1.25), (3.9, -1.25), (4.75, -1.0), (5.0, -.5), (5.0, .5), (4.75, 1.0), (3.9, 1.25), (.01, 1.25)], cx + s * 2.6, 0, 'brass', 'stand', 36, 'x').data.transform(Matrix.Translation(B(0, FLOOR + 5, cz + 2.0)))
    rbox('fork', cx - 4.6, cx + 4.6, -67.6, -65.6, cz - 3.2, cz + 4.4, 'brass', 'stand', .5, 3)
    bm = bmesh.new(); tube(bm, [B(cx - 4.4, FLOOR + 5, cz + 2), B(cx + 4.4, FLOOR + 5, cz + 2)], .8, 14); from_bm('axle', bm, 'brass', 'stand')
leg(-65, -16); leg(65, -16); leg(-40, -232)
rbox('lyretop', -14, 14, -18.5, -13.8, -36, -22, 'lacquer', 'stand', .8, 4)
for s in (-1, 1):
    S = []
    for y, w, t, o in ((-18, 3.4, 3.4, 9.5), (-24, 2.6, 2.9, 8.6), (-34, 2.1, 2.5, 7.6), (-46, 2.2, 2.6, 7.9), (-54, 3.0, 3.1, 9.4), (-57, 3.4, 3.4, 10.2)):
        S.append([B(s * o + w * math.cos(a) * (1 if abs(math.cos(a)) < .8 else .96), y, -29 + t * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)])
    loft('lyrepost', S, 'lacquer', 'stand', 50)
    bm = bmesh.new(); tube(bm, [B(s * 9, -60, -35), B(s * 11, -14, -72)], .62, 14); from_bm('brace', bm, 'brass', 'stand', 60)
    bm = bmesh.new(); tube(bm, [B(s * 2.2, -57, -29), B(s * 2.2, -18, -29)], .28, 10); from_bm('rod', bm, 'brass', 'stand', 60)
bm = bmesh.new(); tube(bm, [B(0, -57, -29), B(0, -18, -29)], .28, 10); from_bm('rod', bm, 'brass', 'stand', 60)
rbox('pedalbox', -15.5, 15.5, -66.5, -56.6, -36.5, -21, 'lacquer', 'stand', 1.0, 5)
for k, cx in enumerate((-7.2, 0, 7.2)):
    S = []
    for z, w, y, t in ((-24, 1.0, -64.6, .5), (-18, 1.0, -64.7, .5), (-14, 1.15, -65.1, .5), (-11, 1.75, -65.6, .5), (-8, 2.5, -65.9, .5), (-5.4, 2.75, -66.0, .5), (-3.6, 2.35, -66.0, .48), (-2.6, 1.4, -66.05, .4), (-2.3, .5, -66.05, .25)):
        S.append([B(cx + w * math.copysign(abs(math.cos(a)) ** .55, math.cos(a)), y + t * math.copysign(abs(math.sin(a)) ** .7, math.sin(a)), z) for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)])
    o = loft(f'pedal{k}', S, 'brass', f'pedal{k}', 50)
for z in (-60, -110, -165): rbox('beam', -66 if z > -150 else -66, 60 if z == -60 else 28 if z == -110 else 6, BOT + .5, BOT + 8, z - 4, z + 4, 'keywood', 'stand', .4, 2)
poly('under', inner.intersection(box(-90, 42, 90, 300)), 1.2, 2.0, 'spruce', 'stand', .02, 1)

# ---------------------------------------------------------------- 椅子
bx, bz, sy = 0, 44, FLOOR + 48
nx, nz = 72, 44
bm = bmesh.new(); grid = []
for j in range(nz + 1):
    row = []
    for i in range(nx + 1):
        u, v = i / nx * 2 - 1, j / nz * 2 - 1
        e = (1 - abs(u) ** 7) ** .4 * (1 - abs(v) ** 6) ** .4 if abs(u) < 1 and abs(v) < 1 else 0
        a, b = u * 3.5, v * 2.5  # ボタンで留めたひし形のふくらみ
        p, q = a + b, a - b
        fold = min(abs(p - round(p)), abs(q - round(q)))
        btn = math.hypot(p - round(p), q - round(q)) if (round(p) + round(q)) % 2 == 0 or True else 1
        y = sy + 1.2 + e * (4.6 - 1.15 * math.exp(-(fold / .085) ** 1.3) * (abs(u) < .97) - 1.5 * math.exp(-(btn / .16) ** 2))
        row.append(bm.verts.new(B(bx + u * 30 * (1 - .02 * v * v), y, bz + v * 17.5 * (1 - .02 * u * u))))
    grid.append(row)
for a, b in zip(grid, grid[1:]):
    for i in range(nx): bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
if sum(f.normal.z for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
from_bm('cushion', bm, 'leather', 'bench', 80)
bm = bmesh.new()
for i in range(-4, 5):
    for j in range(-3, 4):
        for h in (0, .5):
            a, b = i + h, j + h; u, v = a / 3.5, b / 2.5
            if abs(u) < .93 and abs(v) < .93:
                bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=.62, matrix=Matrix.Translation(B(bx + u * 30, sy + 4.45, bz + v * 17.5)) @ Matrix.Scale(.5, 4, (0, 0, 1)))
from_bm('buttons', bm, 'leather', 'bench', 80)
rbox('seat', bx - 30.2, bx + 30.2, sy - 3.2, sy + 1.4, bz - 17.7, bz + 17.7, 'leather', 'bench', .8, 4)
rbox('apron', bx - 28, bx + 28, sy - 10, sy - 3.4, bz - 15.5, bz + 15.5, 'lacquer', 'bench', .5, 3)
for s in (-1, 1):
    for t in (-1, 1):
        def tp(bm, s=s, t=t):
            for v in bm.verts:
                if v.co.z < FLOOR + 5: v.co.x -= s * .9; v.co.y += t * .9
        rbox('bleg', bx + s * 25.5 - 2.3, bx + s * 25.5 + 2.3, FLOOR, sy - 3.6, bz + t * 13 - 2.3, bz + t * 13 + 2.3, 'lacquer', 'bench', .35, 3, tp)
    lathe('knob', [(.01, 0), (1.2, 0), (1.2, 1.4), (3.0, 1.6), (3.3, 2.2), (3.3, 3.2), (3.0, 3.8), (.01, 4)], 0, 0, 'lacquer', 'bench', 28, 'x').data.transform(Matrix.Translation(B(bx + s * 28, sy - 6.6, bz)) @ (Matrix.Identity(4) if s > 0 else Matrix.Rotation(math.pi, 4, 'Z')))

# 金の文字(鍵盤蓋・客席側の側板)
M = lambda x, y, z, rx, rz: Matrix.Translation(B(x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X')
text('logo', 'AUTOMATA', 3.3, 'gilt', 'logo', M(0, 8.0, -15.49, math.radians(90 - 5.8), 0), .015, FONT, 1.25)
text('sidelogo', 'AUTOMATA', 8.4, 'gilt', 'logo', M(W + .02, 9.5, -36, math.radians(90), math.radians(90)), .015, FONT, 1.25)

# ---------------------------------------------------------------- 動く部品(1つ作って、アプリで並べる)
WW, KB, PIV = 2.35, -15, -26
WI = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]; BL = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0]; SH = {1: -.17, 3: .17, 6: -.22, 8: 0, 10: .22}
def key(p):
    pc = p % 12; w = (p // 12 - 1) * 7 + WI[pc] - 5; b = BL[pc] == 1
    return b, (w + 1) * WW - HALF + SH[pc] if b else (w + .5) * WW - HALF
GAP, BW, BF, BACK = .05, 1.16, -5.1, PIV + 2
types = {}
for p in range(21, 109):
    b, x = key(p)
    if b: continue
    room = BW / 2 + .09
    l = key(p - 1)[1] + room - (x - WW / 2 + GAP) if p > 21 and key(p - 1)[0] else 0
    r = x + WW / 2 - GAP - (key(p + 1)[1] - room) if p < 108 and key(p + 1)[0] else 0
    types.setdefault((round(l, 2), round(r, 2)), []).append(p)
kinds = {}
for n, ((l, r), ps) in enumerate(types.items()):
    w = WW / 2 - GAP
    def shape(ins, z0):
        P = [(-w + ins, z0), (w - ins, z0)]
        P += [(w - ins, -BF + ins), (w - r - ins, -BF + ins), (w - r - ins, -BACK)] if r else [(w - ins, -BACK)]
        P += [(-w + l + ins, -BACK), (-w + l + ins, -BF + ins), (-w + ins, -BF + ins)] if l else [(-w + ins, -BACK)]
        return Polygon(P)
    g = f'white{n}'
    poly('top', shape(0, 0).buffer(-.12).buffer(.12, quad_segs=3), -.32, 0, 'ivory', g, .085, 4)
    rbox('front', -w + .02, w - .02, -2.05, -.2, -.42, -.1, 'ivory', g, .05, 2)
    poly('stick', shape(.05, .4), -2.3, -.3, 'keywood', g, .02, 1)
    kinds[g] = ps
bm = bmesh.new()
z0, z1 = BF, BACK
S = []
for y, w, zf in ((-1.2, BW / 2, z0), (.0, BW / 2, z0), (.55, BW / 2 - .04, z0 - .13), (.98, BW / 2 - .085, z0 - .38), (1.12, BW / 2 - .13, z0 - .62), (1.19, BW / 2 - .21, z0 - .86), (1.2, BW / 2 - .32, z0 - 1.05)):
    c = .13; S.append([B(u, y, z) for u, z in ((-w, z1), (w, z1), (w, zf - c), (w - c * .3, zf - c * .3), (w - c, zf), (-w + c, zf), (-w + c * .3, zf - c * .3), (-w, zf - c))])
loft('black', S, 'ebony', 'black', 40)
kinds['black'] = [p for p in range(21, 109) if key(p)[0]]

# ダンパー: 原点は弦の上。弦の本数で幅が変わる
for k, (w, ln) in enumerate(((.52, 5.2), (.72, 4.8), (.66, 4.2))):
    g = f'damper{k}'
    rbox('dfelt', -w * .86, w * .86, .02, .75, -ln / 2 + .2, ln / 2 - .2, 'feltwhite', g, .12, 2)
    rbox('dred', -w * .88, w * .88, .72, .92, -ln / 2 + .15, ln / 2 - .15, 'feltred', g, .03, 1)
    rbox('dhead', -w, w, .9, 2.35, -ln / 2, ln / 2, 'lacquer', g, .2, 3)
    bm = bmesh.new(); tube(bm, [B(0, -9, .3), B(0, 1.2, .3)], .1, 6); from_bm('dwire', bm, 'steel', g)
    lathe('dscrew', [(.01, 2.5), (.17, 2.48), (.2, 2.3)], 0, .3, 'brass', g, 10)
# ハンマー: 原点は軸。頭は弦の真下
bm = bmesh.new(); prof = []
for a in np.linspace(-.35, math.pi + .35, 18): prof.append((math.cos(a) * 1.25 * (1 - .1 * math.sin(a)), 1.0 + math.sin(a) * 1.75))
prof = [(.45, -1.6)] + prof + [(-.45, -1.6)]
loft('hhead', [[B(u, y, z) for z, y in prof] for u in (-.48, .48)], 'feltwhite', 'hammer', 50)
rbox('hmould', -.46, .46, -3.4, .6, -.35, .35, 'maple', 'hammer', .05, 1)
rbox('hshank', -.28, .28, -3.1, -2.55, 0, 13, 'maple', 'hammer', .1, 2)

# ---------------------------------------------------------------- 書き出し
dam = []
for n in notes:
    if n['i'] <= 68:
        d = STRIKE + lerp(8.6, 4.6, n['i'] / 68)
        dam.append([round(n['at'](d), 3), round(ystr(n, d) + .05, 3), -round(d, 3), round(-math.atan(n['slope']), 4), 0 if n['n'] == 1 else 1 if n['n'] == 2 else 2])
ham = [[round(n['x'], 3), round(ystr(n, STRIKE), 3), -STRIKE, round(-math.atan(n['slope']), 4)] for n in notes]
json.dump(dict(keys=kinds, damper=dam, hammer=ham, lid=dict(outline=[[round(x, 2), round(d, 2)] for x, d in main_lid.buffer(-.36).simplify(.05).exterior.coords[:-1]], x=-W - .6, y=TOPY + .15, angle=ANG)), open(OUT + '/piano.json', 'w'), separators=(',', ':'))
out = {}
for g, os_ in GROUP.items():
    dg = bpy.context.evaluated_depsgraph_get()
    bpy.ops.object.select_all(action='DESELECT')
    for o in os_:
        o.select_set(True)
        if o.type == 'MESH' and g != 'wires':  # 広い面が平らに映るように、面の大きさで法線を決める
            m = o.modifiers.new('n', 'WEIGHTED_NORMAL'); m.keep_sharp = True; m.weight = 80
    bpy.context.view_layer.objects.active = os_[0]
    bpy.ops.object.convert(target='MESH')
    if len(os_) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = o.data.name = g; out[g] = o
print({g: sum(len(p.vertices) - 2 for p in o.data.polygons) for g, o in out.items()})
print('types', {k: len(v) for k, v in kinds.items()}, 'holes', len(holes))
bpy.ops.wm.save_as_mainfile(filepath=OUT + '/piano.blend')
