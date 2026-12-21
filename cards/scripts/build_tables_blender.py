"""Blender (bpy) で卓を作って glTF に書き出す。

  SHAPES=oval,stadium,octagon,round  SAMPLES=48  python build_tables_blender.py

形ごとに assets-src/models/table_<形>.glb を書き出し、PREVIEW があれば
一人称と全体の画像を描く(候補を見てもらうため)。

卓は「芯の形(点・線分・多角形)を半径 r でふくらませた形」で作る。こうすると
縁(木のレーストラック・革の手すり)を、外向きの法線に沿ってずらすだけで作れる。
楕円(ババ抜きの卓)だけは別に、楕円の法線でずらす。

座標は Blender(Z が上)。three.js では (x, z, -y) になる。寸法は実物のメートル。
"""
import bpy, bmesh, math, os, random
from mathutils import Vector

S = '/tmp/claude-0/s/232351638511/scratchpad'
T = os.environ.get('TEX', f'{S}/tex')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets-src', 'models')
PREVIEW = os.environ.get('PREVIEW', '')
SHAPES = os.environ.get('SHAPES', 'oval').split(',')
SAMPLES = int(os.environ.get('SAMPLES', '48'))

H = 0.76  # フェルトの高さ
# ブラックジャックの賭けの丸(Blender の座標。three.js では z = -y)。あなた・左・右
BJ_SPOTS = [(0.0, -0.26), (-0.46, -0.06), (0.46, -0.06)]
# 縁の寸法(フェルトの端からの距離)。黒い手すりは細めに
TRACK_W = 0.10   # 木のレーストラックの幅
RAIL_O, RAIL_R = 0.145, 0.045  # 革の手すり(管)の中心と太さ
APRON_O = 0.19


def outline(shape, n=192, inset=0.0):
    """フェルトの縁の点と外向きの法線: [(x, y, nx, ny)]。反時計回り。
    inset だけ内側の線(ベットライン)も、角がつぶれないよう作り直して返す"""
    if shape == 'oval':
        rx, ry = 0.78 - inset, 0.60 - inset
        pts = []
        for i in range(n):
            a = 2 * math.pi * i / n
            nx, ny = math.cos(a) / rx, math.sin(a) / ry
            l = math.hypot(nx, ny)
            pts.append((rx * math.cos(a), ry * math.sin(a), nx / l, ny / l))
        return pts
    if shape == 'round':
        core, r = [(0.0, 0.0)], 0.70
    elif shape == 'stadium':
        # 長い辺(あなたと正面)が少し短めの、角の丸いレーストラック形
        core, r = [(-0.30, 0.0), (0.30, 0.0)], 0.54
    elif shape == 'halfmoon':
        # ブラックジャックの半月形: 奥(ディーラー側)がまっすぐ、手前(客側)が弧
        ra, r = 0.48, 0.30
        core = [(ra * math.cos(math.pi + k * math.pi / 8), ra * math.sin(math.pi + k * math.pi / 8) + 0.25) for k in range(9)]
    elif shape == 'square':
        # 角を大きく丸めた正方形(4辺に1人ずつ)
        r = 0.20
        h = 0.70 - r
        core = [(h, -h), (h, h), (-h, h), (-h, -h)]
    elif shape == 'octagon':
        r = 0.06
        rc = (0.70 - r) / math.cos(math.pi / 8)  # 辺までの距離が 0.70
        core = [(rc * math.cos(math.pi / 8 + k * math.pi / 4), rc * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
    else:
        raise ValueError(shape)
    if inset:
        if r - inset >= 0.05 or len(core) == 1:
            r -= inset
        else:
            # 角の丸みを残したまま、芯を縮める
            ac = min(abs(p[0] * math.cos(a) + p[1] * math.sin(a)) for p, a in zip(core, edge_normals(core)))
            d = inset - (r - 0.05)
            k = (ac - d) / ac if ac > 0 else 1
            core = [(x * k if len(core) > 2 else x - math.copysign(d, x), y * k) for x, y in core]
            r = 0.05
    return rounded(core, r, n)


def edge_normals(core):
    m = len(core)
    if m == 2:
        return [-math.pi / 2, math.pi / 2]
    return [math.atan2(-(core[(k + 1) % m][0] - core[k][0]), core[(k + 1) % m][1] - core[k][1]) for k in range(m)]


def rounded(core, r, n):
    """芯の多角形を半径 r でふくらませた形の縁"""
    m = len(core)
    if m == 1:
        cx, cy = core[0]
        return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n), math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]
    normals = edge_normals(core)  # 各辺の外向き法線の角度(線分は下の辺と上の辺)
    # 全体の長さに応じて点を割り振る
    segs = []  # ('arc', center, a0, a1) / ('line', p, q, ang)
    for k in range(m):
        a0 = normals[k - 1]
        a1 = normals[k]
        while a1 <= a0:
            a1 += 2 * math.pi
        segs.append(('arc', core[k], a0, a1))
        p, q = core[k], core[(k + 1) % m]
        segs.append(('line', p, q, normals[k]))
    lens = [(s[3] - s[2]) * r if s[0] == 'arc' else math.dist(s[1], s[2]) for s in segs]
    total = sum(lens)
    out = []
    for s, L in zip(segs, lens):
        cnt = max(1 if s[0] == 'line' else 2, round(n * L / total))
        for i in range(cnt):
            t = i / cnt
            if s[0] == 'arc':
                a = s[2] + (s[3] - s[2]) * t
                out.append((s[1][0] + r * math.cos(a), s[1][1] + r * math.sin(a), math.cos(a), math.sin(a)))
            else:
                a = s[3]
                x = s[1][0] + (s[2][0] - s[1][0]) * t + r * math.cos(a)
                y = s[1][1] + (s[2][1] - s[1][1]) * t + r * math.sin(a)
                out.append((x, y, math.cos(a), math.sin(a)))
    return out


bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene


def img(p):
    return bpy.data.images.load(p, check_existing=True)


def pbr(name, color=None, normal=None, rough=None, base=None, roughv=0.6, metal=0.0, scale=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = roughv
    b.inputs['Metallic'].default_value = metal
    if base: b.inputs['Base Color'].default_value = (*base, 1)
    uv = None
    if scale != 1.0:
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (scale, scale, scale)
        nt.links.new(tc.outputs['UV'], mp.inputs['Vector']); uv = mp.outputs['Vector']
    def tex(p, cs):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(p)
        t.image.colorspace_settings.name = cs
        if uv: nt.links.new(uv, t.inputs['Vector'])
        return t
    if color:
        nt.links.new(tex(color, 'sRGB').outputs['Color'], b.inputs['Base Color'])
    if rough:
        nt.links.new(tex(rough, 'Non-Color').outputs['Color'], b.inputs['Roughness'])
    if normal:
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tex(normal, 'Non-Color').outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


felt = pbr('Felt', f'{T}/felt_green.jpg', f'{T}/Fabric030/Fabric030_1K-JPG_NormalGL.jpg', roughv=0.95, scale=4)
leather = pbr('Leather', f'{T}/Leather026/Leather026_1K-JPG_Color.jpg', f'{T}/Leather026/Leather026_1K-JPG_NormalGL.jpg',
              f'{T}/Leather026/Leather026_1K-JPG_Roughness.jpg', scale=3)
wood = pbr('Wood', f'{T}/dark_wood/Diffuse.jpg', f'{T}/dark_wood/nor_gl.jpg', f'{T}/dark_wood/Rough.jpg', scale=2)
gold = pbr('Brass', base=(0.85, 0.62, 0.28), roughv=0.3, metal=1.0)


def link(name, bm, mat):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scn.collection.objects.link(ob)
    me.materials.append(mat)
    return ob


def ring(name, pts, profile, mat):
    """縁に沿って、断面 profile [(ずらす量, 高さ)] を押し出した輪"""
    bm = bmesh.new(); rings = []
    for x, y, nx, ny in pts:
        rings.append([bm.verts.new((x + nx * o, y + ny * o, z)) for o, z in profile])
    k = len(profile)
    for i in range(len(rings)):
        r0, r1 = rings[i], rings[(i + 1) % len(rings)]
        for j in range(k):
            bm.faces.new((r0[j], r1[j], r1[(j + 1) % k], r0[(j + 1) % k]))
    return link(name, bm, mat)


def tube(name, pts, offset, z, r, mat, rseg=20, flat=0.75):
    prof = [(offset + r * math.cos(2 * math.pi * j / rseg), z + r * flat * math.sin(2 * math.pi * j / rseg)) for j in range(rseg)]
    ob = ring(name, pts, prof, mat)
    for p in ob.data.polygons: p.use_smooth = True
    return ob


def disc(name, pts, offset, z, mat):
    bm = bmesh.new()
    vs = [bm.verts.new((x + nx * offset, y + ny * offset, z)) for x, y, nx, ny in pts]
    bm.faces.new(vs)
    ob = link(name, bm, mat)
    me = ob.data
    xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]
    w = max(xs) - min(xs); h = max(ys) - min(ys); s = max(w, h)
    uvl = me.uv_layers.new()
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co
        uvl.data[loop.index].uv = (co.x / s + 0.5, co.y / s + 0.5)
    return ob


def planar_uv(ob, s=1.0):
    me = ob.data
    uvl = me.uv_layers.new() if not me.uv_layers else me.uv_layers[0]
    for poly in me.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if abs(n.z) > 0.7: u, v = co.x, co.y
            else: u, v = math.atan2(co.y, co.x) * 1.2, co.z
            uvl.data[li].uv = (u * s, v * s)


def build_table(shape):
    before = set(scn.collection.objects)
    pts = outline(shape)
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    disc('Felt', pts, 0.02, H, felt)
    bl = outline(shape, inset=0.20)
    if shape != 'halfmoon':  # 半月形は線の代わりに賭けの丸
        ring('BetLine', bl, [(0.0, H + 0.0005), (0.012, H + 0.0005), (0.012, H + 0.0012), (0.0, H + 0.0012)], gold)
    rt = ring('Racetrack', pts, [(0.0, H), (TRACK_W + 0.02, H), (TRACK_W + 0.02, H + 0.012), (0.0, H + 0.012)], wood); planar_uv(rt, 1.0)
    tube('Rail', pts, RAIL_O, H + 0.03, RAIL_R, leather)
    ap = ring('Apron', pts, [(APRON_O - 0.10, H - 0.12), (APRON_O, H - 0.12), (APRON_O, H - 0.01), (APRON_O - 0.10, H - 0.01)], wood); planar_uv(ap, 1.0)
    disc('Under', pts, APRON_O, H - 0.12, wood)
    if shape == 'halfmoon':
        # 客3人の賭けの丸(あなた・左・右)
        for cx, cy in BJ_SPOTS:
            circ = [(cx + 0.07 * math.cos(a), cy + 0.07 * math.sin(a), math.cos(a), math.sin(a)) for a in [2 * math.pi * i / 48 for i in range(48)]]
            ring('Spot', circ, [(0.0, H + 0.0005), (0.008, H + 0.0005), (0.008, H + 0.0012), (0.0, H + 0.0012)], gold)
    # 脚: 長い卓は2本
    span = (max(xs) - min(xs)) / 2
    legs = [-span * 0.45, span * 0.45] if shape == 'stadium' else [0.0]
    for lx in legs:
        bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.13, depth=H - 0.14, location=(lx, 0, (H - 0.14) / 2 + 0.02))
        ped = bpy.context.object; ped.data.materials.append(wood); planar_uv(ped, 2)
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.42, depth=0.04, location=(lx, 0, 0.02))
        base = bpy.context.object; base.scale = (1.0, 0.75, 1); base.data.materials.append(wood); planar_uv(base, 2)
    objs = [o for o in scn.collection.objects if o not in before]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join(); tbl = bpy.context.object; tbl.name = f'Table_{shape}'
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return tbl, (max(xs), max(ys))


CR, CH = 0.0195, 0.0033


def chip_mesh(color):
    cap = pbr(f'ChipCap_{color}', f'{T}/chip_cap_{color}.png', roughv=0.45)
    side = pbr(f'ChipSide_{color}', f'{T}/chip_side_{color}.png', roughv=0.45)
    seg = 40
    bm = bmesh.new(); uvk = bm.loops.layers.uv.new()
    bot = [bm.verts.new((CR * math.cos(2 * math.pi * i / seg), CR * math.sin(2 * math.pi * i / seg), 0)) for i in range(seg)]
    top = [bm.verts.new((v.co.x, v.co.y, CH)) for v in bot]
    ft = bm.faces.new(top); fb = bm.faces.new(list(reversed(bot)))
    for f in (ft, fb):
        for l in f.loops: l[uvk].uv = (l.vert.co.x / (2 * CR) + 0.5, l.vert.co.y / (2 * CR) + 0.5)
    for i in range(seg):
        j = (i + 1) % seg
        f = bm.faces.new((bot[i], bot[j], top[j], top[i])); f.material_index = 1
        u0, u1 = i / seg, (i + 1) / seg
        for l, uv in zip(f.loops, ((u0, 0), (u1, 0), (u1, 1), (u0, 1))): l[uvk].uv = uv
    me = bpy.data.meshes.new(f'Chip_{color}'); bm.to_mesh(me); bm.free()
    me.materials.append(cap); me.materials.append(side)
    return me


def preview(shape, tbl, ext):
    """一人称(あなたの席)と全体の絵"""
    random.seed(4)
    chips = {c: chip_mesh(c) for c in ('white', 'red', 'blue', 'green', 'black')}
    temp = []
    def stack(c, n, x, y):
        for k in range(n):
            ob = bpy.data.objects.new('c', chips[c]); scn.collection.objects.link(ob)
            ob.location = (x + random.uniform(-0.001, 0.001), y + random.uniform(-0.001, 0.001), H + 0.0005 + k * CH)
            ob.rotation_euler.z = random.uniform(0, 6.3); temp.append(ob)
    ex, ey = ext
    # 4人の前にチップ(あなた=手前 -y、正面 +y、左右 ±x)
    for sx, sy in [(0, -ey + 0.16), (0, ey - 0.16), (-ex + 0.16, 0), (ex - 0.16, 0)]:
        for k, c in enumerate(('black', 'green', 'blue', 'red')):
            d = (k - 1.5) * 0.045
            if sx == 0: stack(c, random.randint(4, 12), sx + d, sy)
            else: stack(c, random.randint(4, 12), sx, sy + d)
    stack('green', 5, -0.03, 0.08); stack('red', 8, 0.03, 0.1)
    world = scn.world or bpy.data.worlds.new('W'); scn.world = world; world.use_nodes = True
    if 'Env' not in world.node_tree.nodes:
        env = world.node_tree.nodes.new('ShaderNodeTexEnvironment'); env.name = 'Env'; env.image = img(f'{T}/hdri_aft_lounge_1k.hdr')
        bg = world.node_tree.nodes['Background']; bg.inputs['Strength'].default_value = 0.6
        world.node_tree.links.new(env.outputs['Color'], bg.inputs['Color'])
        floor_m = pbr('Floor', base=(0.05, 0.012, 0.02), roughv=0.95)
        bpy.ops.mesh.primitive_plane_add(size=40); bpy.context.object.data.materials.append(floor_m)
        ld = bpy.data.lights.new('Key', 'AREA'); ld.energy = 220; ld.size = 1.2; ld.color = (1, 0.9, 0.75)
        lo = bpy.data.objects.new('Key', ld); scn.collection.objects.link(lo); lo.location = (0, 0, 2.5)
        cam_d = bpy.data.cameras.new('Cam')
        cam = bpy.data.objects.new('Cam', cam_d); scn.collection.objects.link(cam); scn.camera = cam
        scn.render.engine = 'CYCLES'; scn.cycles.samples = SAMPLES; scn.cycles.device = 'CPU'
        try: scn.cycles.use_denoising = True
        except Exception: pass
        scn.render.image_settings.file_format = 'JPEG'; scn.render.image_settings.quality = 86
        scn.view_settings.view_transform = 'Standard'; scn.view_settings.exposure = -0.3
    cam = scn.camera
    def shot(name, loc, target, lens, res=(1280, 720)):
        scn.render.resolution_x, scn.render.resolution_y = res
        cam.data.lens = lens
        cam.location = loc
        d = Vector(target) - Vector(loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = f'{PREVIEW}/table_{shape}_{name}.jpg'; bpy.ops.render.render(write_still=True)
    eye_y = -(ey + RAIL_O + RAIL_R + 0.21)
    shot('pov', (0, eye_y, 1.2), (0, 0.25, H - 0.05), 24)
    shot('top', (1.9, -2.2, 2.4), (0, 0, 0.5), 35)
    for o in temp: bpy.data.objects.remove(o)


for shape in SHAPES:
    for o in [o for o in scn.collection.objects if o.name.startswith('Table_')]:
        bpy.data.objects.remove(o)
    tbl, ext = build_table(shape)
    bpy.ops.object.select_all(action='DESELECT'); tbl.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/table_{shape}.glb', use_selection=True, export_format='GLB',
                              export_image_format='JPEG', export_jpeg_quality=82)
    print('felt half size', shape, ext)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        preview(shape, tbl, ext)
print('DONE')
