# サイコロを Blender で作る(形・材質・彫った目・飾りをサイコロごとに)
#   python make_dice.py <出力フォルダ> [--render <画像フォルダ>] [id ...]
# 出力: die_<id>.glb(モデル)と dice.json(面の向きと目。座標は glTF の Y 上)
# フォントは scripts/fonts の Dela Gothic One(SIL OFL)を使う
import bpy, bmesh, math, json, sys, os, random
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.path.join(HERE, 'fonts')
PHI = (1 + 5 ** 0.5) / 2

# ---------------------------------------------------------------- 材質
def mat(name, base, rough=0.4, metal=0.0, coat=0.0, trans=0.0, ior=1.45, emit=None, estr=0.0, coat_r=0.08):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*base, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = coat_r
    p.inputs['Transmission Weight'].default_value = trans
    p.inputs['IOR'].default_value = ior
    if emit:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = estr
    m.diffuse_color = (*base, 1)
    return m

def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

# よく使う材質
def M(kind, col, **kw):
    c = srgb(col)
    base = {
        'gloss': dict(rough=0.28, coat=0.7),
        'matte': dict(rough=0.75),
        'ceramic': dict(rough=0.45, coat=0.25),
        'metal': dict(rough=0.22, metal=1.0),
        'brushed': dict(rough=0.38, metal=1.0),
        'chrome': dict(rough=0.04, metal=1.0),
        'glass': dict(rough=0.03, trans=1.0, ior=1.5),
        'jelly': dict(rough=0.12, trans=0.75, ior=1.4, coat=0.5),
        'gem': dict(rough=0.05, trans=0.9, ior=1.7, coat=1.0),
        'velvet': dict(rough=0.95),
        'emit': dict(rough=0.4, emit=c, estr=4.0),
        'obsidian': dict(rough=0.06, coat=1.0, coat_r=0.02),
    }[kind]
    base.update(kw)
    return mat(f'{kind}_{col}_{hash(tuple(sorted(kw.items()))) & 0xffff}', c, **base)

# ---------------------------------------------------------------- 形
def solid(shape):
    """面の一覧 [(中心, 法線, 上向き, 内接半径)] と、bmesh を返す(大きさは後でそろえる)"""
    bm = bmesh.new()
    if shape == 'd6':
        bmesh.ops.create_cube(bm, size=1.0)
    elif shape == 'd20':
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.62)
    elif shape == 'd12':
        pts = []
        for x in (-1, 1):
            for y in (-1, 1):
                for z in (-1, 1): pts.append((x, y, z))
        for a in (-1, 1):
            for b in (-1, 1):
                pts += [(0, a / PHI, b * PHI), (a / PHI, b * PHI, 0), (a * PHI, 0, b / PHI)]
        vs = [bm.verts.new(Vector(p) * 0.36) for p in pts]
        bmesh.ops.convex_hull(bm, input=vs)
        bmesh.ops.dissolve_limit(bm, angle_limit=0.02, verts=bm.verts, edges=bm.edges)
    elif shape == 'd8':
        vs = [bm.verts.new(Vector(p) * 0.62) for p in [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)]]
        bmesh.ops.convex_hull(bm, input=vs)
    bm.faces.ensure_lookup_table()
    faces = []
    for f in bm.faces:
        c = f.calc_center_median()
        n = f.normal.copy()
        if shape == 'd6':
            u = Vector((0, 1, 0)) if abs(n.z) > 0.9 else Vector((0, 0, 1))
            if n.z < -0.9: u = Vector((0, -1, 0))
        else:
            far = max(f.verts, key=lambda v: (v.co - c).length).co
            u = far - c
        u = (u - n * u.dot(n)).normalized()
        r = min(((e.verts[0].co + e.verts[1].co) / 2 - c).length for e in f.edges)
        faces.append((c, n, u, r))
    # 向かい合う面を並べる(上の面が最初、その次が下の面)
    faces.sort(key=lambda f: -f[1].z)
    out, left = [], faces[:]
    while left:
        f = left.pop(0)
        out.append(f)
        j = min(range(len(left)), key=lambda i: left[i][1].dot(f[1])) if left else -1
        if j >= 0 and left[j][1].dot(f[1]) < -0.9: out.append(left.pop(j))
    return bm, out

def bevel(bm, width, seg):
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.3]
    bmesh.ops.bevel(bm, geom=edges, offset=width, offset_type='OFFSET', segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)

# ---------------------------------------------------------------- 目(彫る形)
FONTS = {}
def font_for(s):
    for k in ['118', '108', '99', '89', '86', '111']:
        path = os.path.join(FONT_DIR, f'dela-{k}.ttf')
        if not os.path.exists(path): continue
        from_cache = FONTS.get(k)
        if not from_cache:
            from_cache = FONTS[k] = bpy.data.fonts.load(path)
        if all(ch in CHARS.get(k, '') for ch in s): return from_cache
    return FONTS.get('118') or bpy.data.fonts.load(os.path.join(FONT_DIR, 'dela-118.ttf'))

CHARS = {}
def load_charsets():
    try:
        from fontTools.ttLib import TTFont
        for k in ['118', '108', '99', '89', '86', '111']:
            p = os.path.join(FONT_DIR, f'dela-{k}.ttf')
            if os.path.exists(p): CHARS[k] = ''.join(chr(c) for c in TTFont(p).getBestCmap())
    except ImportError:
        CHARS['118'] = '0123456789?-'

def mesh_from(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    return me

def text_mesh(s, h, depth):
    cu = bpy.data.curves.new('txt', 'FONT')
    cu.body = s
    cu.font = font_for(s)
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.size = 1.0
    cu.resolution_u = 8
    cu.extrude = 0.5
    ob = bpy.data.objects.new('txt', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = mesh_from(ob)
    bpy.data.objects.remove(ob)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    xs = [v.co.x for v in bm.verts]; ys = [v.co.y for v in bm.verts]
    w, hh = max(xs) - min(xs), max(ys) - min(ys)
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    k = h / max(hh, w * 0.8)
    for v in bm.verts:
        v.co = Vector(((v.co.x - cx) * k, (v.co.y - cy) * k, (v.co.z + 0.5) * depth - depth + 0.04))
    bm.to_mesh(me); bm.free()
    return me

def shape_mesh(kind, h, depth):
    """フォントにない記号を形で作る(z: 面から下へ depth、上へ 0.04)"""
    bm = bmesh.new()
    def prism(poly):
        vs = [bm.verts.new((x, y, 0.04)) for x, y in poly]
        f = bm.faces.new(vs)
        r = bmesh.ops.extrude_face_region(bm, geom=[f])
        top = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
        for v in top: v.co.z = -depth
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if kind in ('burst', 'star'):
        n, ri = (10, 0.48) if kind == 'burst' else (5, 0.42)
        pts = []
        for i in range(n * 2):
            a = math.pi / 2 + i * math.pi / n
            r = h / 2 if i % 2 == 0 else h / 2 * ri
            pts.append((math.cos(a) * r, math.sin(a) * r))
        prism(pts)
    elif kind == 'ring':  # 輪(内側と外側の壁を持つ閉じた形)
        seg = 64
        ro, ri_ = h / 2, h / 2 * 0.8
        V = []
        for i in range(seg):
            a0 = 2 * math.pi * i / seg
            ca, sa = math.cos(a0), math.sin(a0)
            V.append([bm.verts.new((ca * r_, sa * r_, z)) for r_, z in ((ro, 0.04), (ri_, 0.04), (ri_, -depth), (ro, -depth))])
        for i in range(seg):
            A, B = V[i], V[(i + 1) % seg]
            for k in range(4):
                bm.faces.new((A[k], B[k], B[(k + 1) % 4], A[(k + 1) % 4]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    elif kind == 'eq':
        for y in (-0.16, 0.16):
            prism([(-h * 0.36, y * h - h * 0.07), (h * 0.36, y * h - h * 0.07), (h * 0.36, y * h + h * 0.07), (-h * 0.36, y * h + h * 0.07)])
    elif kind == 'back':  # ↩ 矢印: 右に半円の帯、上に横棒、下の左に矢じり
        R, t = h * 0.3, h * 0.13
        pts = []
        for i in range(21):
            a = math.pi / 2 - math.pi * i / 20
            pts.append((h * 0.08 + math.cos(a) * (R + t / 2), math.sin(a) * (R + t / 2)))
        for i in range(21):
            a = -math.pi / 2 + math.pi * i / 20
            pts.append((h * 0.08 + math.cos(a) * (R - t / 2), math.sin(a) * (R - t / 2)))
        pts += [(-h * 0.3, R - t / 2), (-h * 0.3, R + t / 2)]
        prism(pts)
        prism([(-h * 0.06, -R + t * 1.6), (-h * 0.06, -R - t * 1.6), (-h * 0.42, -R)])
    me = bpy.data.meshes.new('sym'); bm.to_mesh(me); bm.free()
    return me

def place(me, c, n, u, lift=0.0):
    x = u.cross(n)
    m = Matrix((x, u, n)).transposed().to_4x4()
    m.translation = c + n * lift
    me.transform(m)
    return me

# ---------------------------------------------------------------- 飾り
def add_obj(name, me, material):
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(material)
    for p in ob.data.polygons: p.use_smooth = True
    return ob

def sphere(r, at, seg=24):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(at))
    me = bpy.data.meshes.new('s'); bm.to_mesh(me); bm.free()
    return me

def tube(points, r, seg=12):
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions = '3D'
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = Vector(p); bp.handle_left_type = bp.handle_right_type = 'AUTO'
    cu.bevel_depth = r
    cu.bevel_resolution = 4
    cu.use_fill_caps = True
    ob = bpy.data.objects.new('tube', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = mesh_from(ob)
    bpy.data.objects.remove(ob)
    return me

def cone(r1, r2, h, at, axis=(0, 0, 1), seg=24):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis))
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=q.to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(at) + Vector(axis).normalized() * h / 2)
    me = bpy.data.meshes.new('c'); bm.to_mesh(me); bm.free()
    return me

def extras(spec, faces, body):
    out = []
    E = spec.get('extras', [])
    top = max(faces, key=lambda f: f[1].z)
    tc = top[0]
    if 'studs' in E:  # 角に金のびょう
        g = M('metal', '#f2c14e')
        for x in (-1, 1):
            for y in (-1, 1):
                for z in (-1, 1):
                    out.append(add_obj('stud', sphere(0.075, (x * 0.43, y * 0.43, z * 0.43)), g))
    if 'rivets' in E:  # 面のふちにリベット
        g = M('brushed', '#d9dde3')
        for c, n, u, r in faces:
            x = u.cross(n)
            for a in (-1, 1):
                for b in (-1, 1):
                    p = c + (x * a + u * b) * 0.36 + n * 0.0
                    out.append(add_obj('rivet', sphere(0.035, p, 12), g))
    if 'band' in E:  # 真ん中の黒い帯(充電メーター)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, verts=bm.verts, vec=(1.035, 1.035, 0.14))
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 0.05], offset=0.13, segments=4, affect='EDGES')
        me = bpy.data.meshes.new('band'); bm.to_mesh(me); bm.free()
        out.append(add_obj('band', me, M('gloss', '#1d1b26')))
        for i in range(4):
            out.append(add_obj('cell', cone(0.04, 0.04, 0.03, (-0.27 + i * 0.18, -0.52, 0), (0, -1, 0)), M('emit', '#7dff6a', estr=6.0)))
    if 'horns' in E:  # 小さなツノ(先へいくほど細く、外へ反る)
        mb = bpy.data.metaballs.new('horn')
        mb.resolution = 0.012
        for sx in (-1, 1):
            for k in range(26):
                t = k / 25
                x = sx * (0.26 + 0.12 * t + 0.1 * t * t)
                z = 0.44 + 0.34 * t - 0.04 * t * t
                e = mb.elements.new(); e.co = (x, 0.0, z); e.radius = 0.12 * (1 - t) + 0.02
        ob = bpy.data.objects.new('horn', mb)
        bpy.context.scene.collection.objects.link(ob)
        me = mesh_from(ob)
        bpy.data.objects.remove(ob)
        out.append(add_obj('horns', me, M('gloss', '#7a1f3d', rough=0.2, coat=1.0)))
    if 'fuse' in E:  # ばくだんの導火線と火花
        out.append(add_obj('cap', cone(0.17, 0.15, 0.12, (0.18, 0.18, 0.42), (0.35, 0.35, 0.87)), M('brushed', '#9aa0aa')))
        out.append(add_obj('fuse', tube([(0.22, 0.22, 0.5), (0.3, 0.3, 0.64), (0.44, 0.36, 0.74), (0.56, 0.34, 0.76)], 0.04), M('matte', '#d8b47a')))
        out.append(add_obj('spark', sphere(0.08, (0.6, 0.34, 0.77), 16), M('emit', '#ffb52e', estr=20.0)))
        for i in range(6):
            a = i / 6 * math.tau
            out.append(add_obj('ray', cone(0.025, 0.0, 0.13, (0.6, 0.34, 0.77), (math.cos(a), math.sin(a) * 0.5, math.sin(a)), 8), M('emit', '#ffe27a', estr=20.0)))
    if 'sprout' in E:  # ふた葉
        g = M('ceramic', '#5cc45a')
        out.append(add_obj('stem', tube([(0, 0, 0.46), (0.01, 0, 0.58), (0.0, 0.01, 0.66)], 0.022), g))
        for s in (-1, 1):
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=0.1)
            bmesh.ops.scale(bm, verts=bm.verts, vec=(1.4, 0.75, 0.25))
            bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(s * 0.45, 3, 'Y'))
            bmesh.ops.translate(bm, verts=bm.verts, vec=(s * 0.13, 0, 0.7))
            me = bpy.data.meshes.new('leaf'); bm.to_mesh(me); bm.free()
            out.append(add_obj('leaf', me, g))
    if 'drips' in E:  # ペンキのたれ(メタボール)
        mb = bpy.data.metaballs.new('paint')
        mb.resolution = 0.018
        mb.threshold = 0.6
        rnd = random.Random(7)
        for i in range(10):
            a = i / 10 * math.tau + rnd.uniform(-0.15, 0.15)
            x, y = math.cos(a), math.sin(a)
            sc = 0.5 / max(abs(x), abs(y))
            px, py = x * sc, y * sc
            L = rnd.uniform(0.15, 0.6)
            steps = int(L / 0.03) + 2
            for k in range(steps):
                t = k / (steps - 1)
                e = mb.elements.new(); e.co = (px * 1.0, py * 1.0, 0.44 - L * t); e.radius = 0.11 - 0.035 * t
            e = mb.elements.new(); e.co = (px * 1.0, py * 1.0, 0.44 - L); e.radius = 0.1
        # 上の面のふちにだけ、こぼれたペンキ(真ん中の目は見えるように)
        for i in range(28):
            a = i / 28 * math.tau
            x, y = math.cos(a), math.sin(a)
            sc = 0.5 / max(abs(x), abs(y))
            e = mb.elements.new(); e.co = (x * sc * 0.93, y * sc * 0.93, 0.47); e.radius = 0.12
        ob = bpy.data.objects.new('paint', mb)
        bpy.context.scene.collection.objects.link(ob)
        me = mesh_from(ob)
        bpy.data.objects.remove(ob)
        out.append(add_obj('paint', me, M('gloss', '#2fd36b', rough=0.12, coat=1.0)))
    if 'eye' in E:  # 水晶の中の目
        out.append(add_obj('iris', sphere(0.2, (0, 0, 0), 32), M('emit', '#a46bff', estr=3.0)))
        out.append(add_obj('pupil', sphere(0.09, (0, -0.14, 0.0), 20), M('matte', '#120a1c')))
    if 'corners' in E:  # 角の金具
        g = M('metal', '#f0c75e')
        for x in (-1, 1):
            for y in (-1, 1):
                for z in (-1, 1):
                    out.append(add_obj('corner', sphere(0.11, (x * 0.42, y * 0.42, z * 0.42), 20), g))
    return out

# ---------------------------------------------------------------- サイコロ1つ
PIPS = {1: [(0, 0)], 2: [(-1, 1), (1, -1)], 3: [(-1, 1), (0, 0), (1, -1)], 4: [(-1, 1), (1, 1), (-1, -1), (1, -1)],
        5: [(-1, 1), (1, 1), (0, 0), (-1, -1), (1, -1)], 6: [(-1, 1), (1, 1), (-1, 0), (1, 0), (-1, -1), (1, -1)]}

def label_of(v, spec):
    lab = spec.get('labels', {})
    if v in lab: return lab[v]
    if isinstance(v, int) and v < 0: return '−' + str(-v)
    return str(v)

def build(spec):
    shape = spec.get('shape', 'd6')
    bm, faces = solid(shape)
    vals = spec['faces']
    assert len(vals) == len(faces), (spec['id'], len(vals), len(faces))
    bevel(bm, spec.get('bevel', 0.09), spec.get('seg', 5))
    if spec.get('subdiv'):
        bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=spec['subdiv'], use_grid_fill=True)
    me = bpy.data.meshes.new('body'); bm.to_mesh(me); bm.free()
    body = bpy.data.objects.new('body', me)
    bpy.context.scene.collection.objects.link(body)
    for p in me.polygons: p.use_smooth = True
    # 本体の色(面ごとに塗り分けるものもある)
    bodym = spec['body'] if isinstance(spec['body'], list) else [spec['body']]
    for m in bodym: me.materials.append(m)
    if len(bodym) > 1 and 'paint_by' in spec:
        for p in me.polygons: p.material_index = spec['paint_by'](Vector(p.center))
    # 目を彫る
    style = spec.get('style', 'num')
    cut_bm = bmesh.new()
    cut_mats = []
    cutter_me = bpy.data.meshes.new('cut')
    add_bm = bmesh.new()  # 盛り上がり(ドーム)
    ink = spec['ink']
    depth = spec.get('depth', 0.045)
    for (c, n, u, r), v in zip(faces, vals):
        inkm = ink(v) if callable(ink) else ink
        if inkm not in cut_mats: cut_mats.append(inkm)
        mi = cut_mats.index(inkm)
        if style in ('pips', 'domes') and isinstance(v, int) and 1 <= v <= 6:
            x = u.cross(n)
            pr = spec.get('pip', 0.09) * (1.35 if v == 1 and style == 'pips' and spec.get('big1', True) else 1)
            for a, b in PIPS[v]:
                p = c + x * a * 0.26 + u * b * 0.26
                tmp = bmesh.new()
                bmesh.ops.create_uvsphere(tmp, u_segments=24, v_segments=12, radius=pr)
                if style == 'pips':
                    bmesh.ops.translate(tmp, verts=tmp.verts, vec=p + n * (pr - depth))
                    tme = bpy.data.meshes.new('p'); tmp.to_mesh(tme)
                    for poly in tme.polygons: poly.material_index = mi
                    cut_bm.from_mesh(tme); bpy.data.meshes.remove(tme)
                else:
                    bmesh.ops.scale(tmp, verts=tmp.verts, vec=(1, 1, 0.55))
                    bmesh.ops.rotate(tmp, verts=tmp.verts, matrix=Vector((0, 0, 1)).rotation_difference(n).to_matrix())
                    bmesh.ops.translate(tmp, verts=tmp.verts, vec=p - n * 0.01)
                    tme = bpy.data.meshes.new('p'); tmp.to_mesh(tme)
                    for poly in tme.polygons: poly.material_index = mi
                    add_bm.from_mesh(tme); bpy.data.meshes.remove(tme)
                tmp.free()
            continue
        s = label_of(v, spec)
        if s in ('', None): continue
        h = r * 2 * spec.get('size', 0.56) * (0.8 if len(s) >= 2 else 1.0)
        if s in ('burst', 'star', 'ring', 'eq', 'back'):
            tme = shape_mesh(s, h * (1.15 if s != 'ring' else 0.9), depth)
        else:
            tme = text_mesh(s, h, depth)
        place(tme, c, n, u)
        for poly in tme.polygons: poly.material_index = mi
        cut_bm.from_mesh(tme); bpy.data.meshes.remove(tme)
        # 6 と 9 の下線
        if s in ('6', '9') and shape != 'd6':
            ub = bmesh.new()
            bmesh.ops.create_cube(ub, size=1.0)
            bmesh.ops.scale(ub, verts=ub.verts, vec=(h * 0.45, h * 0.09, depth + 0.04))
            bmesh.ops.translate(ub, verts=ub.verts, vec=(0, -h * 0.62, 0.02 - depth / 2))
            ume = bpy.data.meshes.new('u'); ub.to_mesh(ume); ub.free()
            place(ume, c, n, u)
            for poly in ume.polygons: poly.material_index = mi
            cut_bm.from_mesh(ume); bpy.data.meshes.remove(ume)
    if 'ring_marks' in spec:  # 面ごとの輪の模様
        for c, n, u, r in faces:
            tme = shape_mesh('ring', r * 2 * 0.86, depth * 0.6)
            place(tme, c, n, u)
            mi = cut_mats.index(spec['ring_marks']) if spec['ring_marks'] in cut_mats else (cut_mats.append(spec['ring_marks']) or len(cut_mats) - 1)
            for poly in tme.polygons: poly.material_index = mi
            cut_bm.from_mesh(tme); bpy.data.meshes.remove(tme)
    if len(cut_bm.verts):
        cut_bm.to_mesh(cutter_me)
        cutter = bpy.data.objects.new('cutter', cutter_me)
        bpy.context.scene.collection.objects.link(cutter)
        for m in cut_mats: cutter_me.materials.append(m)
        mod = body.modifiers.new('engrave', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.solver = 'EXACT'
        mod.object = cutter
        mod.material_mode = 'TRANSFER'
        mod.use_self = True
        mod.use_hole_tolerant = True
        bpy.context.view_layer.objects.active = body
        body.select_set(True)
        with bpy.context.temp_override(object=body, active_object=body, selected_objects=[body]):
            bpy.ops.object.modifier_apply(modifier='engrave')
        bpy.data.objects.remove(cutter)
    cut_bm.free()
    parts = [body]
    if len(add_bm.verts):
        ame = bpy.data.meshes.new('domes'); add_bm.to_mesh(ame)
        dom = bpy.data.objects.new('domes', ame)
        bpy.context.scene.collection.objects.link(dom)
        for m in cut_mats: ame.materials.append(m)
        for p in ame.polygons: p.use_smooth = True
        parts.append(dom)
    add_bm.free()
    parts += extras(spec, faces, body)
    # 大きさをそろえる(本体の一番長い所が 1)
    bmin = Vector((1e9,) * 3); bmax = Vector((-1e9,) * 3)
    for v in body.data.vertices:
        bmin = Vector(map(min, bmin, v.co)); bmax = Vector(map(max, bmax, v.co))
    k = spec.get('scale', {'d6': 1.0, 'd8': 1.15, 'd12': 1.18, 'd20': 1.22}[shape]) / max(bmax - bmin)
    for p in parts:
        p.data.transform(Matrix.Scale(k, 4))
        p.data.update()
    # 自動スムーズ(角はくっきり)
    for p in parts:
        try:
            with bpy.context.temp_override(object=p, active_object=p, selected_objects=[p], selected_editable_objects=[p]):
                bpy.ops.object.shade_auto_smooth(angle=math.radians(40))
        except Exception:
            pass
    root = bpy.data.objects.new('die_' + spec['id'], None)
    bpy.context.scene.collection.objects.link(root)
    for p in parts: p.parent = root
    face_info = []
    for (c, n, u, r), v in zip(faces, vals):
        g = lambda w: [round(w.x, 5), round(w.z, 5), round(-w.y, 5)]
        face_info.append({'v': v if isinstance(v, int) else str(v), 'n': g(n), 'u': g(u)})
    return root, parts, face_info

def export(root, parts, path):
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for p in parts: p.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_image_format='WEBP')

# ---------------------------------------------------------------- 見本の絵
def render(root, faces_info, spec, path):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 96
    try: sc.cycles.use_denoising = True
    except Exception: pass
    sc.render.resolution_x = sc.render.resolution_y = 420
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    w = bpy.data.worlds.new('w'); sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.75, 0.8, 0.9, 1); bg.inputs['Strength'].default_value = 0.6
    def light(name, loc, energy, size, col=(1, 1, 1)):
        L = bpy.data.lights.new(name, 'AREA'); L.energy = energy; L.size = size; L.color = col
        o = bpy.data.objects.new(name, L); o.location = loc
        o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
    light('key', (2.5, -2.5, 3.5), 260, 2.5, (1, 0.96, 0.9))
    light('fill', (-3, -1.5, 1.5), 90, 3, (0.85, 0.9, 1))
    light('rim', (-1, 3, 2.5), 160, 2)
    # 影を受ける床
    bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, -0.5))
    fl = bpy.context.active_object; fl.is_shadow_catcher = True
    cam = bpy.data.cameras.new('cam'); cam.lens = 85
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    co.location = (2.6, -3.4, 2.6)
    co.rotation_euler = (Vector((0, 0, 0.05)) - co.location).to_track_quat('-Z', 'Y').to_euler()
    # 見せたい面をカメラの方へ(上の面と手前の2面が見える角度)
    hero = spec.get('hero')
    if hero is not None:
        f = next((f for f in faces_info if f['v'] == hero), faces_info[0])
        n = Vector((f['n'][0], -f['n'][2], f['n'][1]))
        u = Vector((f['u'][0], -f['u'][2], f['u'][1]))
        D = Vector((0.25, -0.35, 0.9)).normalized()
        U = Vector((-0.55, 0.75, 0.3)); U = (U - D * U.dot(D)).normalized()
        U = Matrix.Rotation(math.radians(38), 3, D) @ U
        Ml = Matrix((u.cross(n), u, n)).transposed()
        Mt = Matrix((U.cross(D), U, D)).transposed()
        root.rotation_mode = 'QUATERNION'; root.rotation_quaternion = (Mt @ Ml.transposed()).to_quaternion()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

# ---------------------------------------------------------------- サイコロたち
def specs():
    ivory = M('ceramic', '#f6f0e1', coat=0.6, rough=0.3)
    navy = M('gloss', '#1f2440')
    red = M('gloss', '#e8343f')
    white = M('gloss', '#ffffff', rough=0.25)
    gold = M('metal', '#f2c14e')
    S = []
    S.append(dict(id='normal', body=ivory, style='pips', ink=lambda v: red if v == 1 else navy, faces=[1, 6, 2, 5, 3, 4], bevel=0.1, hero=1))
    S.append(dict(id='twin', body=M('jelly', '#ff8fc0'), style='domes', ink=white, pip=0.085, faces=[1, 6, 2, 5, 3, 4], bevel=0.16, seg=6, hero=5))
    S.append(dict(id='wild', body=M('obsidian', '#2a1650'), ink=lambda v: M('emit', '#ffd23f', estr=2.5) if v == '?' else gold,
                  faces=[1, '?', 2, 5, 3, 4], bevel=0.08, extras=['studs'], hero='?'))
    S.append(dict(id='pita', body=M('ceramic', '#9fd98c', rough=0.5), ink=M('matte', '#24521f'), faces=[3, 4, 3, 5, 4, 5],
                  ring_marks=M('matte', '#24521f'), size=0.5, bevel=0.1, hero=4))
    S.append(dict(id='boomerang', body=M('ceramic', '#c08a52', rough=0.6), ink=M('matte', '#3b2313'), faces=[1, 6, 2, 5, 3, 4], labels={1: 'back'},
                  bevel=0.12, hero=1))
    S.append(dict(id='charge', body=M('jelly', '#ffc23a', trans=0.55), ink=M('matte', '#3b2a00'), faces=[1, 6, 2, 5, 3, 4], extras=['band'], bevel=0.1, size=0.5, hero=1))
    S.append(dict(id='rocket', body=M('metal', '#e2443a', rough=0.3, metal=0.7), ink=white, faces=[10, 0, 8, 0, 9, 0], extras=['rivets'], bevel=0.05, size=0.55, hero=10))
    S.append(dict(id='snail', body=M('matte', '#a8794f', rough=0.7), ink=M('matte', '#fff3dc'), faces=[1, 3, 2, 2, 3, 1], bevel=0.26, seg=8, hero=3))
    S.append(dict(id='bank', body=M('metal', '#f2c14e', rough=0.2), ink=M('gloss', '#5a3200'), faces=['¥', 6, 2, 5, 3, 4], labels={}, bevel=0.07, hero='¥'))
    S.append(dict(id='scale', body=M('brushed', '#cfd3db'), ink=lambda v: M('gloss', '#1fa35c') if isinstance(v, int) and v % 2 == 0 else M('gloss', '#e8343f'),
                  faces=[1, 6, 2, 5, 3, 4], bevel=0.08, hero=2))
    S.append(dict(id='double', body=M('gloss', '#ff8a2a'), style='pips', ink=white, big1=False, faces=[1, 6, 2, 5, 3, 4], bevel=0.12, hero=6))
    S.append(dict(id='paint', body=M('matte', '#fbfbf7', rough=0.6), ink=M('gloss', '#1f2440'), faces=[1, 6, 2, 5, 3, 4], extras=['drips'], bevel=0.09, hero=1))
    S.append(dict(id='magnet', body=[M('gloss', '#e0353f'), M('brushed', '#cfd3db')], paint_by=lambda c: 0 if c.x > 0 else 1, subdiv=4,
                  ink=M('gloss', '#ffffff'), faces=[1, 6, 2, 5, 3, 4], bevel=0.08, hero=3))
    S.append(dict(id='curse', body=M('obsidian', '#26102e'), ink=M('emit', '#b46bff', estr=5.0), faces=[1, 3, 2, 2, 3, 1], extras=['horns'], bevel=0.08, hero=1))
    S.append(dict(id='bomb', body=M('gloss', '#22232b', rough=0.35), ink=lambda v: M('emit', '#ff3b2a', estr=2.0) if v == 'burst' else M('matte', '#f2f2f2'),
                  faces=['burst', 1, 2, 5, 3, 4], extras=['fuse'], bevel=0.3, seg=8, hero='burst'))
    S.append(dict(id='thief', body=[M('gloss', '#20243a'), M('gloss', '#f4f1e8')], paint_by=lambda c: (int(math.floor((c.z + 0.5) * 7)) % 2),
                  subdiv=6, ink=gold, faces=[2, 7, 3, 6, 4, 5], bevel=0.08, hero=7))
    S.append(dict(id='tornado', body=M('glass', '#bfe6ff', rough=0.12), ink=M('gloss', '#1b5ea8'), faces=[1, 6, 2, 5, 3, 4], bevel=0.12, hero=4))
    S.append(dict(id='oracle', body=M('glass', '#f4f0ff', rough=0.0), ink=M('matte', '#f7f4ff', rough=0.9), faces=[1, 6, 2, 5, 3, 4], extras=['eye'], bevel=0.1, hero=5))
    S.append(dict(id='compass', body=M('brushed', '#c9974a'), ink=M('gloss', '#3a2410'), faces=['star', 6, 2, 5, 3, 4], ring_marks=M('gloss', '#3a2410'), size=0.5, bevel=0.07, hero='star'))
    S.append(dict(id='mimic', body=M('chrome', '#e9edf3'), ink=M('gloss', '#20243a'), faces=['eq'] * 6, bevel=0.1, hero='eq'))
    S.append(dict(id='egg', body=M('ceramic', '#fff1c8', rough=0.45), ink=M('matte', '#a06a1a'), faces=[1, 6, 2, 5, 3, 4], extras=['sprout'], bevel=0.2, seg=8, hero=1))
    S.append(dict(id='star', shape='d12', body=M('gloss', '#2b39c9', rough=0.18), ink=lambda v: M('emit', '#ffd23f', estr=3.0) if v == 'star' else gold,
                  faces=[1, 'star', 2, 11, 3, 10, 4, 9, 5, 8, 6, 7], bevel=0.035, size=0.58, hero='star'))
    S.append(dict(id='fate', body=M('velvet', '#14121c'), ink=lambda v: M('metal', '#f2c14e', rough=0.15) if v == 'star' else M('matte', '#3a3550'),
                  faces=['star', 0, 0, 0, 0, 0], labels={0: 'ring'}, bevel=0.08, size=0.7, hero='star'))
    S.append(dict(id='gamble', body=M('gem', '#d81e3a'), ink=M('gloss', '#ffffff'), faces=[1, 10, 1, 10, 1, 10], extras=['corners'], bevel=0.06, size=0.55, hero=10))
    S.append(dict(id='icosa', shape='d20', body=M('gloss', '#ff6b5a'), ink=M('gloss', '#fff6ee'),
                  faces=[1, 20, 2, 19, 3, 18, 4, 17, 5, 16, 6, 15, 7, 14, 8, 13, 9, 12, 10, 11], bevel=0.03, size=0.62, hero=20))
    S.append(dict(id='underdog', body=M('gloss', '#ff4d5e'), ink=lambda v: gold if v == '↑' else white, faces=['↑', 6, 2, 5, 3, 4], bevel=0.1, hero='↑'))
    return S

def main():
    args = sys.argv[1:]
    out = args.pop(0)
    rdir = None
    if '--render' in args:
        i = args.index('--render'); rdir = args[i + 1]; del args[i:i + 2]
    os.makedirs(out, exist_ok=True)
    if rdir: os.makedirs(rdir, exist_ok=True)
    load_charsets()
    meta_path = os.path.join(out, 'dice.json')
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    ids = args
    for spec in specs_cached(ids):
        print('==', spec['id'], flush=True)
        root, parts, info = build(spec)
        export(root, parts, os.path.join(out, f"die_{spec['id']}.glb"))
        meta[spec['id']] = {'faces': info}
        if rdir: render(root, info, spec, os.path.join(rdir, f"{spec['id']}.png"))
        json.dump(meta, open(meta_path, 'w'), ensure_ascii=False, indent=1)

def specs_cached(ids):
    # 材質は build のたびに作り直す(read_factory_settings で消えるため)
    names = ids or [s['id'] for s in specs()]
    for n in names:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        FONTS.clear()
        spec = next(s for s in specs() if s['id'] == n)
        yield spec

if __name__ == '__main__':
    main()
