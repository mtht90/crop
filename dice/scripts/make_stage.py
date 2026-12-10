# 机の上のジオラマ(ステージ)を Blender で作る
#   python make_stage.py <出力フォルダ> [--render <画像フォルダ>]
# 出力: stage.glb(見た目)、stage.json(マスの位置とつながり。座標は glTF の Y 上)
# 高さ: 机(0) → ノート(1.6) → 本の塔(1.8 / 3.4 / 4.8) → マグの頂上(9.2)
import bpy, bmesh, math, json, sys, os, random
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))

rng = np.random.default_rng(7)
random.seed(7)

def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

# ---------------------------------------------------------------- 模様(numpy で描いて画像にする)
def smooth_noise(h, w, cells, seed):
    r = np.random.default_rng(seed).random((cells[0] + 3, cells[1] + 3))
    ys = np.linspace(0, cells[0], h, endpoint=False) + 1
    xs = np.linspace(0, cells[1], w, endpoint=False) + 1
    yi, xi = ys.astype(int), xs.astype(int)
    fy, fx = (ys - yi)[:, None], (xs - xi)[None, :]
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a = r[yi][:, xi]; b = r[yi][:, xi + 1]; c = r[yi + 1][:, xi]; d = r[yi + 1][:, xi + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

def fbm(h, w, base, seed, oct=4):
    out = np.zeros((h, w)); amp = 1; tot = 0
    for o in range(oct):
        out += amp * smooth_noise(h, w, (base[0] * 2 ** o, base[1] * 2 ** o), seed + o); tot += amp; amp *= 0.5
    return out / tot

def hexc(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])

def image(name, rgb):
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    a = np.ones((h, w, 4)); a[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(a.astype(np.float32).ravel())
    img.pack()
    return img

def tex_wood():
    h, w = 1024, 2048
    n = fbm(h, w, (6, 3), 1)
    y = np.linspace(0, 1, h)[:, None]
    rings = np.sin((y * 70 + n * 9) * math.pi) * 0.5 + 0.5
    rings = rings ** 3
    fine = fbm(h, w, (160, 4), 9, 2)
    dark, light = hexc('#8a5430'), hexc('#c98d58')
    t = (0.55 + 0.45 * (1 - rings) * (0.7 + 0.3 * fine))[..., None]
    planks = ((np.arange(h) % (h // 4)) < 3)[:, None, None]
    col = dark + (light - dark) * t
    return np.where(planks, col * 0.55, col)

def tex_lines(paper='#f4eedf', line='#cfc4ab', n=48, h=512, w=64):
    a = np.tile(hexc(paper), (h, w, 1))
    rows = (np.arange(h) % (h // n)) == 0
    a[rows] = hexc(line)
    return a * (0.96 + 0.04 * fbm(h, w, (8, 2), 3, 2))[..., None]

def tex_cloth(col, seed):
    h = w = 512
    c = hexc(col)
    weave = (np.sin(np.arange(w) * 1.6)[None, :] * np.sin(np.arange(h) * 1.6)[:, None]) * 0.04
    n = fbm(h, w, (6, 6), seed, 3)
    return c * (0.9 + 0.12 * n + weave)[..., None]

def tex_felt(col):
    h = w = 512
    return hexc(col) * (0.85 + 0.25 * fbm(h, w, (40, 40), 21, 3))[..., None]

def tex_tape():
    h, w = 64, 512
    a = hexc('#e6cf96') * (0.9 + 0.12 * fbm(h, w, (4, 60), 31, 3))[..., None]
    return a

def tex_ruler():
    h, w = 128, 2048
    a = np.tile(hexc('#f4d24b'), (h, w, 1))
    for i in range(0, w, 16):
        L = 60 if i % 160 == 0 else 38 if i % 80 == 0 else 22
        a[h - L:, i:i + 3] = hexc('#3a2e1c')
    return a

def tex_kraft():
    h = w = 512
    return hexc('#b98a5a') * (0.85 + 0.25 * fbm(h, w, (30, 30), 41, 4))[..., None]

# ---------------------------------------------------------------- 材質
MATS = {}
def mat(name, col=None, img=None, rough=0.5, metal=0.0, coat=0.0, trans=0.0, sheen=0.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    if img is not None:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
        nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    else:
        p.inputs['Base Color'].default_value = (*srgb(col), 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Transmission Weight'].default_value = trans
    p.inputs['Sheen Weight'].default_value = sheen
    if col: m.diffuse_color = (*srgb(col), 1)
    MATS[name] = m
    return m

# ---------------------------------------------------------------- 形
ROOT = None
def link(o):
    bpy.context.scene.collection.objects.link(o)
    o.parent = ROOT
    return o

def box_uv(bm, scale):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            co = l.vert.co
            if ax == 2: u, v = co.x, co.y
            elif ax == 0: u, v = co.y, co.z
            else: u, v = co.x, co.z
            l[uv].uv = (u * scale[0], v * scale[1])

def finish(name, bm, m, bevel=0.0, seg=3, uvs=(0.1, 0.1), smooth=True):
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    box_uv(bm, uvs)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth:
        me.shade_smooth()
        try: me.set_sharp_from_angle(angle=math.radians(35))
        except Exception: pass
    me.materials.append(m)
    return link(bpy.data.objects.new(name, me))

def box(name, size, loc, m, bevel=0.06, rot=0.0, uvs=(0.1, 0.1)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    o = finish(name, bm, m, bevel, uvs=uvs)
    o.location = loc; o.rotation_euler = (0, 0, math.radians(rot))
    return o

def cyl(name, r, h, loc, m, seg=48, bevel=0.04, r2=None, rot=(0, 0, 0), uvs=(0.1, 0.1)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    o = finish(name, bm, m, bevel, seg=2, uvs=uvs)
    o.location = loc; o.rotation_euler = rot
    return o

def tube_ring(name, R, r, loc, m, rot=(0, 0, 0), seg=40, rseg=16):
    bm = bmesh.new()
    verts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        row = []
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            p = Vector(((R + r * math.cos(b)) * math.cos(a), 0, 0))
            p = Vector(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
            row.append(bm.verts.new(p))
        verts.append(row)
    for i in range(seg):
        for j in range(rseg):
            bm.faces.new((verts[i][j], verts[(i + 1) % seg][j], verts[(i + 1) % seg][(j + 1) % rseg], verts[i][(j + 1) % rseg]))
    o = finish(name, bm, m, 0)
    o.location = loc; o.rotation_euler = rot
    return o

def rod(name, a, b, r, m, seg=16):
    v = b - a
    o = cyl(name, r, v.length, (0, 0, 0), m, seg=seg, bevel=0)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = v.normalized().to_track_quat('Z', 'Y')
    o.location = a.lerp(b, 0.5)
    return o

def sphere(name, r, at, m):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=r)
    o = finish(name, bm, m, 0); o.location = at
    return o

def sweep(name, pts, width, thick, m, uvs=(1, 1)):
    """道の帯(テープの坂・定規)。pts は中心線"""
    bm = bmesh.new()
    rows = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.cross(Vector((0, 0, 1))).normalized() * (width / 2)
        up = Vector((0, 0, -thick))
        rows.append([bm.verts.new(p - side), bm.verts.new(p + side), bm.verts.new(p + side + up), bm.verts.new(p - side + up)])
    for a, b in zip(rows, rows[1:]):
        for k in range(4):
            bm.faces.new((a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]))
    bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv = bm.loops.layers.uv.verify()
    L = [0.0]
    for a, b in zip(pts, pts[1:]): L.append(L[-1] + (b - a).length)
    idx = {v: (i, k) for i, r in enumerate(rows) for k, v in enumerate(r)}
    for f in bm.faces:
        for l in f.loops:
            i, k = idx[l.vert]
            l[uv].uv = (L[i] * uvs[0] / 8, (0 if k in (0, 3) else 1) * uvs[1])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(m)
    return link(bpy.data.objects.new(name, me))

# ---------------------------------------------------------------- 文房具
def book(name, w, d, h, loc, rot, cover, seed):
    """表紙(布)とページの束。w×d が置いた面、h が厚み"""
    c = mat(f'cloth_{cover}', img=image(f'cloth_{cover}', tex_cloth(cover, seed)), rough=0.85, sheen=0.3)
    pages = mat('pages', img=image('pages', tex_lines()), rough=0.9)
    t = 0.14
    g = []
    g.append(box(f'{name}_bottom', (w, d, t), (0, 0, t / 2), c, 0.04, uvs=(0.25, 0.25)))
    g.append(box(f'{name}_top', (w, d, t), (0, 0, h - t / 2), c, 0.04, uvs=(0.25, 0.25)))
    g.append(box(f'{name}_spine', (t * 1.4, d, h), (-w / 2 + t * 0.7, 0, h / 2), c, 0.08, uvs=(0.25, 0.25)))
    g.append(box(f'{name}_pages', (w - 0.3, d - 0.3, h - 2 * t), (0.1, 0, h / 2), pages, 0.02, uvs=(0.5, 1 / max(h, 0.1) / 1.0)))
    piv = bpy.data.objects.new(name, None); link(piv)
    for o in g: o.parent = piv
    piv.location = loc; piv.rotation_euler = (0, 0, math.radians(rot))
    return piv

def notebook(name, w, d, h, loc, rot, cover):
    c = mat(f'nb_{cover}', cover, rough=0.6, coat=0.2)
    pages = mat('pages', img=image('pages', tex_lines()), rough=0.9)
    piv = bpy.data.objects.new(name, None); link(piv)
    a = box(f'{name}_cov', (w, d, h), (0, 0, h / 2), c, 0.05)
    b = box(f'{name}_pg', (w - 0.08, d + 0.02, h - 0.1), (0.08, 0, h / 2), pages, 0.02, uvs=(0.5, 2.0))
    # リング
    rm = mat('ring', '#c9ccd2', rough=0.25, metal=1.0)
    rings = []
    for i in range(9):
        y = -d / 2 + 0.5 + i * (d - 1) / 8
        rings.append(tube_ring(f'{name}_r{i}', h * 0.55, 0.04, (-w / 2, y, h / 2), rm, rot=(math.pi / 2, 0, 0), seg=20, rseg=6))
    for o in [a, b, *rings]: o.parent = piv
    piv.location = loc; piv.rotation_euler = (0, 0, math.radians(rot))
    return piv

def pencil(name, length, loc, rot, col, r=0.22):
    body = mat(f'pencil_{col}', col, rough=0.35, coat=0.6)
    wood = mat('pencil_wood', '#e8c08a', rough=0.7)
    lead = mat('lead', '#2b2b2e', rough=0.3)
    piv = bpy.data.objects.new(name, None); link(piv)
    a = cyl(f'{name}_b', r, length, (0, 0, 0), body, seg=6, bevel=0.02)
    b = cyl(f'{name}_t', r, r * 3.2, (0, 0, length / 2 + r * 1.6), wood, seg=6, bevel=0.0, r2=r * 0.22)
    c = cyl(f'{name}_l', r * 0.22, r * 0.7, (0, 0, length / 2 + r * 3.2 + r * 0.2), lead, seg=12, bevel=0.0, r2=0.0)
    e = cyl(f'{name}_e', r * 1.02, r * 1.4, (0, 0, -length / 2 - r * 0.7), mat('eraser_pink', '#f29a9a', rough=0.8), seg=24, bevel=0.03)
    for o in (a, b, c, e): o.parent = piv
    piv.location = loc; piv.rotation_euler = rot
    return piv

def eraser_steps(name, a, b, n, w=1.6):
    """a→b を n 段の消しゴム階段で結ぶ"""
    em = mat('eraser', '#f6f3ec', rough=0.85)
    sm = mat('sleeve', '#3d7bd9', rough=0.6)
    for i in range(n):
        t = (i + 1) / (n + 1)
        p = a.lerp(b, t)
        h = p.z
        dirv = (b - a); dirv.z = 0; ang = math.degrees(math.atan2(dirv.y, dirv.x))
        step = (b - a).length / (n + 1)
        box(f'{name}_{i}', (step * 1.15, w, h), (p.x, p.y, h / 2), em, 0.08, ang)
        box(f'{name}_s{i}', (step * 0.6, w + 0.04, h * 0.6), (p.x, p.y, h * 0.35), sm, 0.04, ang)

# ---------------------------------------------------------------- ステージの組み立て
def build():
    global ROOT
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    ROOT = bpy.data.objects.new('stage', None); bpy.context.scene.collection.objects.link(ROOT)

    # 机
    wood = mat('desk', img=image('desk', tex_wood()), rough=0.5, coat=0.12)
    box('desk', (60, 40, 2.0), (0, 2, -1.0), wood, 0.25, uvs=(1 / 60, 1 / 40))

    # ノートの段(上面 1.6)
    notebook('nb1', 11, 7.6, 0.55, (-5, 4.5, 0), 2, '#3f8f6b')
    notebook('nb2', 10.6, 7.4, 0.55, (-5.1, 4.4, 0.55), -1.5, '#e9a23b')
    notebook('nb3', 10.4, 7.2, 0.5, (-5, 4.5, 1.1), 0.5, '#4a74c9')

    # 本の塔(上面 1.8 / 3.4 / 4.8)
    book('bk1', 12, 8.5, 1.8, (8, 7, 0), 0, '#c8443c', 3)
    book('bk2', 9.5, 6.8, 1.6, (7.4, 8.2, 1.8), 6, '#2f5f9e', 5)
    book('bk3', 7.2, 5.2, 1.4, (7.2, 8.9, 3.4), -5, '#d8a531', 8)

    # マグ(上面 9.2 にコースターのふた)
    MUGC = Vector((17.5, 14.5, 0)); MR = 3.2; MH = 9.0
    cer = mat('ceramic', '#f3efe6', rough=0.18, coat=0.6)
    cyl('mug', MR, MH, (MUGC.x, MUGC.y, MH / 2), cer, seg=64, bevel=0.15)
    tube_ring('mug_handle', 2.0, 0.45, (MUGC.x + MR + 0.9, MUGC.y + 0.6, 4.8), cer, rot=(math.pi / 2, 0, 0.35), seg=36, rseg=14)
    cork = mat('cork', img=image('cork', tex_kraft()), rough=0.9)
    cyl('coaster', MR + 0.5, 0.35, (MUGC.x, MUGC.y, MH + 0.175), cork, seg=64, bevel=0.08)
    gold = mat('goal', '#ffcc3d', rough=0.25, metal=0.6, coat=0.6)
    cyl('goal_pad', 1.4, 0.18, (MUGC.x, MUGC.y, MH + 0.44), gold, seg=48, bevel=0.06)
    flag = mat('flag', '#e8433a', rough=0.6)
    cyl('goal_pole', 0.07, 3.0, (MUGC.x + 0.9, MUGC.y + 0.6, MH + 1.9), mat('pole', '#d9dce2', rough=0.3, metal=1.0), seg=12, bevel=0)
    box('goal_flag', (1.4, 0.05, 0.9), (MUGC.x + 1.6, MUGC.y + 0.6, MH + 2.9), flag, 0.02)

    # ---- コース(中心線)
    D, N, B1, B2, B3 = 0.0, 1.6, 1.8, 3.4, 4.8
    P = lambda x, y, z: Vector((x, y, z))
    desk_pts = [P(-17, -8, D), P(-10, -10, D), P(-2, -10, D), P(6, -9, D), P(12, -6, D), P(13, -2, D), P(8, -1, D), P(1, -2, D), P(-5, -2.5, D), P(-9, -1.5, D)]
    nb_pts = [P(-9, 2, N), P(-8.5, 6.5, N), P(-4, 7.3, N), P(-1.5, 4.8, N), P(-1.5, 3, N)]
    bk1_pts = [P(3.0, 3.6, B1), P(8, 3.4, B1), P(12.4, 4.2, B1)]
    bk2_pts = [P(10.6, 6.3, B2), P(7, 5.6, B2), P(3.8, 6.4, B2)]
    bk3_pts = [P(5.0, 9.2, B3), P(8.5, 8.0, B3), P(10.2, 9.6, B3)]
    # テープのらせん坂(マグのまわりを登る)
    RR = MR + 1.1
    a0 = math.atan2(9.6 - MUGC.y, 10.2 - MUGC.x)
    spiral = []
    for i in range(41):
        t = i / 40
        a = a0 + t * math.radians(250)
        z = B3 + (MH + 0.35 - B3) * (t ** 1.05)
        spiral.append(P(MUGC.x + RR * math.cos(a), MUGC.y + RR * math.sin(a), z))

    def smooth_path(pts, n=12):
        """Catmull-Rom で中心線をなめらかに"""
        out = []
        for i in range(len(pts) - 1):
            p0 = pts[max(i - 1, 0)]; p1 = pts[i]; p2 = pts[i + 1]; p3 = pts[min(i + 2, len(pts) - 1)]
            for k in range(n):
                t = k / n
                out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
        out.append(pts[-1])
        return out

    def sample(pts, step=1.6, start=0.0):
        out = []; acc = start
        for a, b in zip(pts, pts[1:]):
            seg = (b - a).length
            while acc <= seg:
                out.append(a.lerp(b, acc / seg)); acc += step
            acc -= seg
        return out

    route = []
    for seg in (desk_pts, nb_pts, bk1_pts, bk2_pts, bk3_pts):
        route.append(sample(smooth_path(seg)))
    route.append(sample(spiral, 1.5, 0.9)[:-1])
    spaces = [p for r in route for p in r]
    goal = P(MUGC.x, MUGC.y, MH + 0.55)
    spaces.append(goal)

    # 階段と橋
    eraser_steps('st_nb', desk_pts[-1], nb_pts[0], 3)
    pencil('br_pencil', 4.6, (0.7, 3.3, N + 0.15), (0, math.pi / 2, 0.04), '#2e9e5b')
    eraser_steps('st_b2', P(12.4, 4.2, B1), P(10.6, 6.3, B2), 1)
    eraser_steps('st_b3', P(3.8, 6.4, B2), P(5.0, 9.2, B3), 1)
    tape = mat('tape', img=image('tape', tex_tape()), rough=0.8)
    sweep('tape_ramp', smooth_path(spiral, 3), 1.6, 0.12, tape)
    # らせん坂の支え(洗濯ばさみの柱)
    clip = mat('clip', '#5fb7c9', rough=0.5, coat=0.3)
    for i in (6, 14, 22, 30):
        p = spiral[i]
        cyl(f'prop_{i}', 0.12, p.z, (p.x + (p.x - MUGC.x) * 0.12, p.y + (p.y - MUGC.y) * 0.12, p.z / 2 - 0.1), clip, seg=12, bevel=0)

    # 定規のすべり台(頂上の手前 → 机)
    sl_top = P(MUGC.x - 1.2, MUGC.y - MR - 1.6, MH - 1.4)
    sl_bot = P(13.5, -4.6, 0.12)
    ruler = mat('ruler', img=image('ruler', tex_ruler()), rough=0.25, coat=0.6)
    sl = smooth_path([sl_top, sl_top.lerp(sl_bot, 0.5) + Vector((0.6, 0, -0.3)), sl_bot], 10)
    sweep('ruler_slide', sl, 1.7, 0.16, ruler, uvs=(1, 1))
    railm = mat('rail', '#e8433a', rough=0.4, coat=0.4)
    for sgn in (-1, 1):
        rail = []
        for i, p in enumerate(sl):
            t = (sl[min(i + 1, len(sl) - 1)] - sl[max(i - 1, 0)]).normalized()
            rail.append(p + t.cross(Vector((0, 0, 1))).normalized() * 0.85 * sgn + Vector((0, 0, 0.3)))
        sweep(f'rail_{sgn}', rail, 0.14, 0.45, railm)
    # すべり台の柱
    for k in (0.15, 0.45):
        p = sl[int(k * (len(sl) - 1))]
        rod(f'slpost_{k}', Vector((p.x, p.y, 0)), Vector((p.x, p.y, p.z - 0.15)), 0.12, mat('pole', '#d9dce2'))
    # はしご(鉛筆2本+横木)で 机 → 本1
    la, lb = P(5.5, -0.6, 0), P(5.5, 2.4, B1 + 0.1)
    for dx in (-0.55, 0.55):
        v = lb - la; mid = la.lerp(lb, 0.5)
        pencil(f'lad_{dx}', v.length, (mid.x + dx, mid.y, mid.z), (math.atan2(-v.y, v.z), 0, 0), '#e2a83a', 0.13)
    for k in range(1, 5):
        p = la.lerp(lb, k / 5)
        cyl(f'rung_{k}', 0.07, 1.2, (p.x, p.y, p.z), mat('pole', '#d9dce2'), seg=10, bevel=0, rot=(0, math.pi / 2, 0))

    # マス(丸いチップ)
    TYPES = {'plain': '#f3ead6', 'up': '#5cc27a', 'down': '#e8574c', 'shop': '#4f8de0', 'event': '#f2b83a', 'start': '#ffffff'}
    kinds = ['plain'] * len(spaces)
    kinds[0] = 'start'
    for i in range(4, len(spaces) - 1, 6): kinds[i] = 'event'
    def nearest(p): return min(range(len(spaces)), key=lambda i: (spaces[i] - p).length)
    lad_from, lad_to = nearest(la), nearest(lb)
    sl_from, sl_to = nearest(sl_top + Vector((0, 0, 1.4))), nearest(sl_bot)
    kinds[lad_from] = 'up'; kinds[sl_from] = 'down'
    for i in (nearest(P(-2, -10, 0)), nearest(P(-4, 7.3, N)), nearest(P(7, 5.6, B2))): kinds[i] = 'shop'
    kinds[-1] = 'goal'
    chips = []
    for i, (p, k) in enumerate(zip(spaces, kinds)):
        if k == 'goal': continue
        m = mat(f'chip_{k}', TYPES[k], rough=0.35, coat=0.5)
        rim = mat('chip_rim', '#2a221a', rough=0.5)
        c = cyl(f'space_{i:02d}', 0.52, 0.16, (p.x, p.y, p.z + 0.08), m, seg=32, bevel=0.05)
        r = cyl(f'space_{i:02d}_rim', 0.58, 0.1, (p.x, p.y, p.z + 0.04), rim, seg=32, bevel=0.03)
        chips.append(c)

    # ダイスタワーとトレイ(手前左)
    TW = Vector((-17, -1.5, 0))
    walnut = mat('walnut', img=image('walnut', tex_wood() * 0.62), rough=0.55, coat=0.15)
    felt = mat('felt', img=image('felt', tex_felt('#1f6343')), rough=1.0, sheen=0.6)
    brass = mat('brass', '#d6a84a', rough=0.3, metal=1.0)
    ivory = mat('ivory', '#f6f0e2', rough=0.35, coat=0.5)
    red = mat('pip_red', '#d8362c', rough=0.4, coat=0.5)
    ink = mat('pip_ink', '#231a12', rough=0.4)
    tw, td, th = 3.2, 3.2, 8.5
    U = (0.35, 0.35)
    box('tower_back', (tw, 0.3, th), (TW.x, TW.y + td / 2, th / 2), walnut, 0.06, uvs=U)
    box('tower_l', (0.3, td, th), (TW.x - tw / 2 + 0.15, TW.y, th / 2), walnut, 0.06, uvs=U)
    box('tower_r', (0.3, td, th), (TW.x + tw / 2 - 0.15, TW.y, th / 2), walnut, 0.06, uvs=U)
    box('tower_front', (tw, 0.3, th - 2.2), (TW.x, TW.y - td / 2, 2.2 + (th - 2.2) / 2), walnut, 0.06, uvs=U)
    # 台座・帯・上のふち(真鍮)と、のこぎり形の胸壁
    box('tower_plinth', (tw + 0.5, td + 0.5, 0.35), (TW.x, TW.y, 0.175), walnut, 0.08, uvs=U)
    for z in (2.2, 5.4):
        box(f'tower_band_{z}', (tw + 0.12, td + 0.12, 0.22), (TW.x, TW.y, z), brass, 0.04)
    box('tower_cap', (tw + 0.5, td + 0.5, 0.35), (TW.x, TW.y, th + 0.1), walnut, 0.1, uvs=U)
    for i in range(4):
        for j in range(4):
            if 0 < i < 3 and 0 < j < 3: continue
            if (i + j) % 2: continue
            x = TW.x - (tw + 0.5) / 2 + 0.35 + i * (tw - 0.2) / 3
            y = TW.y - (td + 0.5) / 2 + 0.35 + j * (td - 0.2) / 3
            box(f'tower_crenel_{i}{j}', (0.7, 0.7, 0.7), (x, y, th + 0.6), walnut, 0.08, uvs=U)
    box('tower_hole', (tw - 0.9, td - 0.9, 0.4), (TW.x, TW.y, th + 0.12), mat('hole', '#1a120b', rough=1), 0.05)
    # 正面の大きなサイコロの飾り(5の目、まん中は赤)
    fz = 3.8; fy = TW.y - td / 2 - 0.2
    box('tower_emblem', (1.7, 0.3, 1.7), (TW.x, fy, fz), ivory, 0.22)
    for k, (dx, dz) in enumerate(((0, 0), (-0.45, 0.45), (0.45, -0.45), (-0.45, -0.45), (0.45, 0.45))):
        o = sphere(f'tower_pip_{k}', 0.17 if k else 0.24, Vector((TW.x + dx, fy - 0.12, fz + dz)), red if k == 0 else ink)
        o.scale = (1, 0.45, 1)
    # 中の段(物理の当たり判定にもそのまま使う)
    for i, (z, s) in enumerate(((6.8, 1), (4.9, -1), (3.0, 1))):
        o = box(f'tower_baffle_{i}', (tw - 0.6, 2.2, 0.18), (TW.x, TW.y + 0.45 * s, z), walnut, 0.03)
        o.rotation_euler = (math.radians(-30 * s), 0, 0)
    box('tower_ramp', (tw - 0.6, td + 0.6, 0.18), (TW.x, TW.y - 0.3, 1.05), felt, 0.02).rotation_euler = (math.radians(20), 0, 0)
    # トレイ
    TR = Vector((TW.x + 0.4, TW.y - 5.2, 0)); trw, trd = 7.5, 6.0
    box('tray_floor', (trw, trd, 0.25), (TR.x, TR.y, 0.125), felt, 0.03)
    box('tray_wf', (trw + 0.6, 0.3, 0.9), (TR.x, TR.y - trd / 2, 0.45), walnut, 0.08)
    box('tray_wl', (0.3, trd, 0.9), (TR.x - trw / 2, TR.y, 0.45), walnut, 0.08)
    box('tray_wr', (0.3, trd, 0.9), (TR.x + trw / 2, TR.y, 0.45), walnut, 0.08)
    box('tray_wb_l', (2.0, 0.3, 0.9), (TR.x - trw / 2 + 1.0, TR.y + trd / 2, 0.45), walnut, 0.08)
    box('tray_wb_r', (2.6, 0.3, 0.9), (TR.x + trw / 2 - 1.3, TR.y + trd / 2, 0.45), walnut, 0.08)

    # 小物
    pencil('pc1', 9, (-22, 6, 0.24), (0, math.pi / 2, math.radians(20)), '#e8433a')
    pencil('pc2', 8, (-21, 8, 0.24), (0, math.pi / 2, math.radians(-8)), '#3d7bd9')
    pencil('pc3', 7, (24, -6, 0.24), (0, math.pi / 2, math.radians(70)), '#f2b83a')
    sticky = mat('sticky', '#ffe873', rough=0.8)
    for i, (x, y, r) in enumerate(((-17, -9.5, 8), (-15.6, -8.2, -14), (22, 2, 20))):
        box(f'sticky_{i}', (3.2, 3.2, 0.06), (x, y, 0.03 + i * 0.002), sticky, 0.01, r)
    # 卓上ライト(奥左)
    lampm = mat('lamp', '#2f5f50', rough=0.35, coat=0.6)
    base, elbow, head = Vector((-23, 16, 0.5)), Vector((-20.5, 15.5, 11)), Vector((-12.5, 13, 13.5))
    cyl('lamp_base', 2.6, 0.5, (base.x, base.y, 0.25), lampm, seg=48, bevel=0.15)
    rod('lamp_arm1', base, elbow, 0.22, lampm)
    rod('lamp_arm2', elbow, head, 0.22, lampm)
    sphere('lamp_joint', 0.45, elbow, lampm)
    shade_dir = (Vector((-4, 4, 0)) - head).normalized()
    o = cyl('lamp_shade', 1.0, 3.4, (0, 0, 0), lampm, seg=48, bevel=0.05, r2=2.8)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = shade_dir.to_track_quat('Z', 'Y')
    o.location = head + shade_dir * 1.2
    b = sphere('lamp_bulb', 0.8, head + shade_dir * 2.4, mat('bulb', '#fff4d6', rough=0.2))
    # 光は笠の中から出すので、笠と電球は影を落とさない(すき間から漏れる光の筋を防ぐ)
    for x in (o, b): x.visible_shadow = False

    meta = {
        'spaces': [{'p': [round(p.x, 3), round(p.z, 3), round(-p.y, 3)], 'k': k} for p, k in zip(spaces, kinds)],
        'links': {'ladder': [lad_from, lad_to], 'slide': [sl_from, sl_to]},
        'tower': {'top': [TW.x, th + 0.3, -TW.y], 'tray': [TR.x, 0.25, -TR.y], 'traySize': [trw, trd]},
        'goal': [goal.x, goal.z, -goal.y],
    }
    return meta, TW, TR, MUGC

# ---------------------------------------------------------------- 絵
def setup_render(w, h, samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples
    try: sc.cycles.use_denoising = True
    except Exception: pass
    sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    sc.cycles.sample_clamp_indirect = 4.0; sc.cycles.sample_clamp_direct = 20.0; sc.cycles.blur_glossy = 1.0
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Base Contrast'
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
    bg = wd.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (*srgb('#fbead0'), 1); bg.inputs['Strength'].default_value = 0.45
    def light(name, kind, loc, energy, size, col, target=(0, 4, 2)):
        L = bpy.data.lights.new(name, kind); L.energy = energy; L.color = col
        if kind == 'AREA': L.size = size
        else: L.shadow_soft_size = size
        o = bpy.data.objects.new(name, L); o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
    light('lamp', 'SPOT', (-11, 12.6, 12.4), 90000, 2.5, srgb('#ffd8a8'), (2, 2, 0))
    bpy.data.lights['lamp'].spot_size = math.radians(120); bpy.data.lights['lamp'].spot_blend = 0.6
    light('window', 'AREA', (30, -30, 40), 60000, 30, srgb('#cfe0ff'))
    light('fill', 'AREA', (-30, -40, 20), 12000, 30, srgb('#fff2e0'))

def shoot(name, loc, target, lens, outdir, fstop=5.6):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new(name); cam.lens = lens
    cam.dof.use_dof = fstop > 0; cam.dof.aperture_fstop = max(fstop, 1)
    co = bpy.data.objects.new(name, cam); sc.collection.objects.link(co)
    co.location = loc; co.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam.dof.focus_distance = (Vector(target) - Vector(loc)).length
    sc.camera = co
    sc.render.filepath = os.path.join(outdir, name + '.png')
    bpy.ops.render.render(write_still=True)

def main():
    argv = sys.argv[1:]
    out = argv[0]; os.makedirs(out, exist_ok=True)
    meta, TW, TR, MUGC = build()
    with open(os.path.join(out, 'stage.json'), 'w') as f: json.dump(meta, f)
    print('spaces', len(meta['spaces']))
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'stage.glb'), export_format='GLB', use_selection=True,
                              export_yup=True, export_apply=True, export_image_format='WEBP')
    if '--render' in argv:
        rd = argv[argv.index('--render') + 1]; os.makedirs(rd, exist_ok=True)
        which = argv[argv.index('--render') + 2:] or ['overview', 'climb', 'tower']
        setup_render(1600, 900, int(os.environ.get('SAMPLES', 64)))
        # 見本としてトレイにサイコロを置く(書き出しには入れない)
        md = os.path.join(HERE, '..', 'public', 'assets', 'models')
        for name, dx, dy, rz in (('normal', -1.2, 0.4, 25), ('icosa', 1.4, -0.8, -10)):
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=os.path.join(md, f'die_{name}.glb'))
            new = [o for o in bpy.data.objects if o not in before]
            for o in new:
                if o.parent is None:
                    o.location = (TR.x + dx, TR.y + dy, 0.25 + 0.66); o.rotation_euler.z += math.radians(rz); o.scale = (1.3, 1.3, 1.3)
        if 'overview' in which: shoot('overview', (-6, -44, 30), (1, 3, 2.5), 40, rd, 0)
        if 'climb' in which: shoot('climb', (-2, -12, 10), (13, 10, 5), 30, rd)
        if 'tower' in which: shoot('tower', (-6, -22, 9), (-16, -4.5, 3.8), 38, rd)

main()
