# 寿司屋の舞台を Blender で組み立てて GLB に書き出す
# 使い方: blender -b --python scripts/build_stage.py -- public/models/stage.glb
#   先に python3 scripts/make_stage_textures.py でテクスチャを作っておく
#
# 座標はゲーム(three.js)側の向きで書く: x 右, y 上, z 手前。カウンターの天板が y=0, 床が y=-1。
import math
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, 'stage', 'tex')
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.join(HERE, '..', 'public', 'models', 'stage.glb')

# ゲームと合わせる値(src/world.ts)
LANE_BACK = -11.2  # 奥の壁(ここから寿司が出てくる)
LANE_FRONT = 2.3
LANE_HALF = 0.86  # ベルトの半幅
COUNTER_OUT = 1.62  # お客さん側カウンターの外側
SEATS = [-0.3, -2.9, -5.6, -8.4]
SEAT_X = 2.05

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def P(x, y, z):
    """ゲームの座標 → Blender の座標"""
    return (x, -z, y)


# ---------- 材質 ----------
_mats = {}


def mat(name, color=(0.8, 0.8, 0.8), tex=None, rough=0.6, metal=0.0, emit=0.0, emit_color=None):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    img_node = None
    if tex:
        img = bpy.data.images.load(os.path.join(TEX, tex))
        img_node = nt.nodes.new('ShaderNodeTexImage')
        img_node.image = img
        nt.links.new(img_node.outputs['Color'], bsdf.inputs['Base Color'])
    if emit > 0:
        if img_node:
            nt.links.new(img_node.outputs['Color'], bsdf.inputs['Emission Color'])
        else:
            bsdf.inputs['Emission Color'].default_value = (*(emit_color or color), 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    _mats[name] = m
    return m


def lin(h):
    """#rrggbb → リニアの色"""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


STEEL = mat('steel', lin('#c9ced4'), rough=0.28, metal=0.9)
BELT = mat('belt', tex='belt.png', rough=0.35, metal=0.3)
HINOKI = mat('hinoki', tex='wood_light.jpg', rough=0.55)
DARK = mat('darkwood', tex='wood_dark.jpg', rough=0.6)
RED_WOOD = mat('redwood', tex='wood_red.jpg', rough=0.5)
PLASTER = mat('plaster', tex='plaster.jpg', rough=0.95)
FLOOR = mat('floor', tex='floor.jpg', rough=0.8)
NOREN = mat('noren', tex='noren.png', rough=0.95)
SIGN = mat('sign', tex='sign.jpg', rough=0.5)
MENU = mat('menu', tex='menu.jpg', rough=0.7)
LANTERN = mat('lantern', tex='lantern.jpg', rough=0.7, emit=0.9)
SHOJI = mat('shoji', tex='shoji.png', rough=0.9, emit=0.7)
KITCHEN = mat('kitchen', lin('#3b2a1f'), rough=0.9)
CUSHION = mat('cushion', lin('#c8382a'), rough=0.6)
CHROME = mat('chrome', lin('#d9dde2'), rough=0.2, metal=1.0)
CERAMIC = mat('ceramic', lin('#5f7f4c'), rough=0.3)
BLACK = mat('black', lin('#1d1a18'), rough=0.5)
GARI = mat('gari', lin('#f2b8b0'), rough=0.5)
OKE_IN = mat('okeInside', lin('#2a1a10'), rough=0.9)
WOOD_MID = mat('woodmid', tex='wood_mid.jpg', rough=0.7)
TAGS = mat('tags', tex='tags.jpg', rough=0.75)
TABLET = mat('tablet', tex='tablet.png', rough=0.3, emit=0.8)
CEIL_LIGHT = mat('ceilLight', tex='ceiling_light.jpg', rough=0.9, emit=0.55)
WHITE = mat('white', lin('#f4efe6'), rough=0.45)
GOLD = mat('gold', lin('#d9a83a'), rough=0.3, metal=0.8)
LEAF = mat('leaf', lin('#3f6b2e'), rough=0.7)
MATCHA = mat('matcha', lin('#4f7a3a'), rough=0.4)


# ---------- 形を作る道具 ----------
def new_obj(name, bm, material):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    ob.data.materials.append(material)
    return ob


def box_uv(bm, scale):
    """面の向きに合わせて、世界座標で UV を貼る(木目などが同じ大きさで並ぶ)"""
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            co = l.vert.co
            if ax == 0:
                u, v = co.y, co.z
            elif ax == 1:
                u, v = co.x, co.z
            else:
                u, v = co.x, co.y
            l[uv].uv = (u * scale, v * scale)


def box(name, x0, x1, y0, y1, z0, z1, material, uv=0.5, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        bx, by, bz = v.co
        gx = x0 + (bx + 0.5) * (x1 - x0)
        gy = y0 + (bz + 0.5) * (y1 - y0)
        gz = z0 + (-by + 0.5) * (z1 - z0)
        v.co = P(gx, gy, gz)
    bm.normal_update()
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect='EDGES', profile=0.5)
    bm.normal_update()
    box_uv(bm, uv)
    return new_obj(name, bm, material)


def cyl(name, x, z, y0, y1, r, material, segs=24, r_top=None, uv=0.5, cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r, radius2=r if r_top is None else r_top, depth=1.0)
    for v in bm.verts:
        bx, by, bz = v.co
        v.co = P(x + bx, y0 + (bz + 0.5) * (y1 - y0), z - by)
    bm.normal_update()
    # 側面は周方向に、ふたは上から UV
    uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for l in f.loops:
            co = l.vert.co
            if abs(f.normal.z) > 0.7:
                l[uvl].uv = (co.x * uv * 2, co.y * uv * 2)
            else:
                a = math.atan2(co.y + z, co.x - x)
                l[uvl].uv = ((a / (2 * math.pi) + 0.5), co.z * uv)
    return new_obj(name, bm, material)


def plane(name, corners, material, uvs=((0, 0), (1, 0), (1, 1), (0, 1))):
    """4 隅(ゲーム座標)と UV を指定した板"""
    bm = bmesh.new()
    vs = [bm.verts.new(P(*c)) for c in corners]
    f = bm.faces.new(vs)
    uvl = bm.loops.layers.uv.verify()
    for l, t in zip(f.loops, uvs):
        l[uvl].uv = t
    bm.normal_update()
    return new_obj(name, bm, material)


# ---------- レーン ----------
box('laneBody', -0.98, 0.98, -0.5, 0.02, LANE_BACK - 1.4, LANE_FRONT, STEEL, bevel=0.02)
for s in (-1, 1):
    box('laneGuard', min(s * 0.86, s * 0.99), max(s * 0.86, s * 0.99), 0.0, 0.15, LANE_BACK - 1.4, LANE_FRONT, STEEL, bevel=0.035)
box('laneCap', -0.99, 0.99, -0.5, 0.15, LANE_FRONT, LANE_FRONT + 0.14, STEEL, bevel=0.04)

# ベルトの上面(ゲーム側でテクスチャを流す)。UV の v はレーン方向に 0.9 ごとに 1
TILE = 0.9
zb, zf = LANE_BACK - 1.4, LANE_FRONT
belt = plane(
    'BeltTop',
    [(-LANE_HALF, 0.04, zf), (LANE_HALF, 0.04, zf), (LANE_HALF, 0.04, zb), (-LANE_HALF, 0.04, zb)],
    BELT,
    uvs=[(0, zf / TILE), (1, zf / TILE), (1, zb / TILE), (0, zb / TILE)],
)
belt.name = 'BeltTop'

# ---------- カウンター ----------
for s in (-1, 1):
    xa, xb = sorted((s * 0.99, s * COUNTER_OUT))
    box('counterTop', xa, xb, -0.08, 0.0, LANE_BACK, 6.5, HINOKI, uv=0.6, bevel=0.015)
    xa2, xb2 = sorted((s * (COUNTER_OUT - 0.05), s * (COUNTER_OUT + 0.04)))
    box('counterEdge', xa2, xb2, -0.12, 0.025, LANE_BACK, 6.5, DARK, uv=0.6, bevel=0.012)
    xa3, xb3 = sorted((s * (COUNTER_OUT - 0.12), s * (COUNTER_OUT - 0.06)))
    box('counterFront', xa3, xb3, -1.0, -0.08, LANE_BACK, 6.5, DARK, uv=0.6)
    xa4, xb4 = sorted((s * (COUNTER_OUT - 0.12), s * (COUNTER_OUT + 0.05)))
    box('counterKick', xa4, xb4, -1.0, -0.88, LANE_BACK, 6.5, BLACK)

# 手前(板前側)の作業台と、ゴミ用の桶
box('chefTop', -1.9, 1.9, -0.08, 0.0, LANE_FRONT + 0.14, 6.5, HINOKI, uv=0.6, bevel=0.015)
box('manaita', -1.65, -0.85, 0.0, 0.06, 2.6, 3.35, HINOKI, uv=1.2, bevel=0.012)
box('manaita', 0.85, 1.65, 0.0, 0.06, 2.6, 3.35, HINOKI, uv=1.2, bevel=0.012)
OKE_Z = 2.95
cyl('oke', 0, OKE_Z, -0.3, 0.2, 0.44, RED_WOOD, segs=28, uv=2.0)
cyl('okeIn', 0, OKE_Z, 0.0, 0.205, 0.38, OKE_IN, segs=28)
for y in (-0.15, 0.12):
    cyl('okeBand', 0, OKE_Z, y, y + 0.045, 0.455, BLACK, segs=28)

# ---------- 床・奥の壁・横の壁・天井 ----------
plane('floor', [(-6, -1, 6), (6, -1, 6), (6, -1, LANE_BACK), (-6, -1, LANE_BACK)], FLOOR,
      uvs=[(0, 0), (12 / 1.2, 0), (12 / 1.2, (6 - LANE_BACK) / 1.2), (0, (6 - LANE_BACK) / 1.2)])

W = 3.2  # 横の壁の位置
TOP = 4.0
OPEN_X, OPEN_Y = 1.15, 1.05
zw = LANE_BACK
box('backWallL', -W, -OPEN_X, -1, TOP, zw - 0.2, zw, PLASTER, uv=0.35)
box('backWallR', OPEN_X, W, -1, TOP, zw - 0.2, zw, PLASTER, uv=0.35)
box('backWallTop', -OPEN_X, OPEN_X, OPEN_Y, TOP, zw - 0.2, zw, PLASTER, uv=0.35)
box('kitchen', -OPEN_X, OPEN_X, -1, OPEN_Y, zw - 1.6, zw - 1.5, KITCHEN)
box('kitchenSideL', -OPEN_X - 0.05, -OPEN_X, -1, OPEN_Y, zw - 1.6, zw - 0.2, KITCHEN)
box('kitchenSideR', OPEN_X, OPEN_X + 0.05, -1, OPEN_Y, zw - 1.6, zw - 0.2, KITCHEN)
box('kitchenTop', -OPEN_X, OPEN_X, OPEN_Y - 0.05, OPEN_Y, zw - 1.6, zw - 0.2, KITCHEN)
# 柱と梁
for x in (-W + 0.08, -OPEN_X - 0.08, OPEN_X + 0.08, W - 0.08):
    box('post', x - 0.09, x + 0.09, -1, TOP, zw - 0.05, zw + 0.1, DARK, uv=0.8, bevel=0.01)
box('beamLow', -W, W, OPEN_Y, OPEN_Y + 0.16, zw - 0.05, zw + 0.12, DARK, uv=0.8, bevel=0.01)
box('beamTop', -W, W, 3.2, 3.4, zw - 0.05, zw + 0.12, DARK, uv=0.8, bevel=0.01)
box('wainscot', -W, W, -1, 0.0, zw - 0.02, zw + 0.03, DARK, uv=0.8)

# 看板「回転寿司」
box('signBoard', -1.12, 1.12, 1.32, 1.92, zw + 0.1, zw + 0.16, DARK, bevel=0.015)
plane('sign', [(-1.08, 1.35, zw + 0.165), (1.08, 1.35, zw + 0.165), (1.08, 1.89, zw + 0.165), (-1.08, 1.89, zw + 0.165)], SIGN)

# 品書きの木札(左右)
for s in (-1, 1):
    x0, x1 = (-3.0, -1.4) if s < 0 else (1.4, 3.0)
    box('menuRail', x0 - 0.06, x1 + 0.06, 2.62, 2.7, zw + 0.1, zw + 0.16, DARK, bevel=0.01)
    plane('menu', [(x0, 1.67, zw + 0.13), (x1, 1.67, zw + 0.13), (x1, 2.62, zw + 0.13), (x0, 2.62, zw + 0.13)], MENU)

# のれん(3 枚に分ける。少しだけ前後に波打たせる)
nx = [-1.1, -0.38, 0.38, 1.1]
for i in range(3):
    a, b = nx[i] + 0.015, nx[i + 1] - 0.015
    u0, u1 = (a + 1.1) / 2.2, (b + 1.1) / 2.2
    dz = 0.04 * (1 if i % 2 == 0 else -1)
    plane('noren', [(a, 0.42, zw + 0.25 + dz), (b, 0.42, zw + 0.25 + dz), (b, OPEN_Y, zw + 0.22), (a, OPEN_Y, zw + 0.22)], NOREN,
          uvs=[(u0, 0), (u1, 0), (u1, 1), (u0, 1)])
box('norenPole', -1.2, 1.2, OPEN_Y - 0.03, OPEN_Y + 0.01, zw + 0.2, zw + 0.25, DARK)

# 横の壁: 下は板張り、上はしっくいと障子
for s in (-1, 1):
    xa, xb = sorted((s * W, s * (W + 0.2)))
    box('sideWall', xa, xb, -1, TOP, zw, 6, PLASTER, uv=0.35)
    xi = s * (W - 0.01)
    xc, xd = sorted((s * (W - 0.04), s * W))
    box('sideWainscot', xc, xd, -1, 0.25, zw, 6, DARK, uv=0.8)
    box('sideBeam', xc - 0.04 * (s > 0), xd + 0.04 * (s < 0), 2.55, 2.7, zw, 6, DARK, uv=0.8)
    for z0 in (-10.2, -7.6, -5.0, -2.4, 0.2, 2.8):
        z1 = z0 + 2.0
        za, zb2 = (z0, z1) if s > 0 else (z1, z0)
        plane('shoji', [(xi, 0.5, za), (xi, 0.5, zb2), (xi, 2.4, zb2), (xi, 2.4, za)], SHOJI)
        box('sidePost', xc - 0.05 * (s > 0), xd + 0.05 * (s < 0), 0.25, 2.55, z1 + 0.15, z1 + 0.45, DARK, uv=0.8)

plane('ceiling', [(-6, TOP, zw), (6, TOP, zw), (6, TOP, 6), (-6, TOP, 6)], DARK, uvs=[(0, 0), (6, 0), (6, 8), (0, 8)])

# ---------- ちょうちん ----------
def lantern(x, z, y=2.15):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1.0, location=(0, 0, 0))
    ob = bpy.context.active_object
    ob.name = 'lantern'
    ob.data.materials.append(LANTERN)
    for v in ob.data.vertices:
        v.co.x *= 0.3
        v.co.y *= 0.3
        v.co.z *= 0.4
    ob.location = P(x, y, z)
    cyl('lanternCap', x, z, y + 0.33, y + 0.43, 0.14, BLACK, segs=16)
    cyl('lanternCap', x, z, y - 0.43, y - 0.33, 0.14, BLACK, segs=16)
    cyl('lanternCord', x, z, y + 0.43, TOP, 0.012, BLACK, segs=6)
    # 下のふさ
    cyl('lanternTassel', x, z, y - 0.62, y - 0.43, 0.035, CUSHION, segs=8, r_top=0.015)


for s in (-1, 1):
    lantern(s * 2.3, zw + 0.6)
    for z in (-7.0, -3.4, 0.2):
        lantern(s * 2.65, z, 2.3)

# ---------- 椅子と、席ごとの湯のみ・ガリ・しょうゆ ----------
for s in (-1, 1):
    for z in SEATS:
        x = s * SEAT_X
        cyl('stoolBase', x, z, -1.0, -0.96, 0.26, CHROME, segs=20)
        cyl('stoolPole', x, z, -0.96, -0.42, 0.045, CHROME, segs=12)
        cyl('stoolSeat', x, z, -0.44, -0.3, 0.3, CUSHION, segs=24)
        cx = s * 1.36
        cyl('yunomi', cx, z - 0.5, 0.0, 0.17, 0.075, CERAMIC, segs=16, r_top=0.085)
        cyl('yunomiTea', cx, z - 0.5, 0.0, 0.155, 0.074, mat('tea', lin('#8a9a3a'), rough=0.1), segs=16)
        box('gariBox', cx - 0.09, cx + 0.09, 0.0, 0.08, z + 0.42, z + 0.62, HINOKI, uv=2.0, bevel=0.008)
        box('gari', cx - 0.07, cx + 0.07, 0.08, 0.1, z + 0.44, z + 0.6, GARI)
        cyl('soy', s * 1.5, z + 0.45, 0.0, 0.16, 0.04, BLACK, segs=12)
        cyl('soyCap', s * 1.5, z + 0.45, 0.16, 0.2, 0.025, CUSHION, segs=12)
        # お湯の蛇口
        cyl('tap', s * 1.06, z - 0.15, 0.0, 0.22, 0.03, CHROME, segs=10)
        box('tapSpout', min(s * 1.06, s * 1.2), max(s * 1.06, s * 1.2), 0.18, 0.22, z - 0.17, z - 0.13, CHROME)


# ---------- 天井: 格天井と明かり ----------
CELL_Z = 1.3
xs = [-W, -1.6, 0.0, 1.6, W]
zs = [zw + i * CELL_Z for i in range(int((6 - zw) / CELL_Z) + 1)]
for x in xs:
    box('ceilBeam', x - 0.06, x + 0.06, TOP - 0.16, TOP, zw, 6, DARK, uv=0.8)
for z in zs:
    box('ceilBeam', -W, W, TOP - 0.13, TOP, z - 0.05, z + 0.05, DARK, uv=0.8)
for i in range(len(xs) - 1):
    for j in range(len(zs) - 1):
        x0, x1, z0, z1 = xs[i] + 0.06, xs[i + 1] - 0.06, zs[j] + 0.05, zs[j + 1] - 0.05
        box('ceilPanel', x0, x1, TOP - 0.03, TOP - 0.01, z0, z1, WOOD_MID, uv=0.6)
        # 真ん中の 2 列は、ひとつおきに和紙の明かり
        if i in (1, 2) and j % 2 == 1:
            box('ceilLight', x0 + 0.22, x1 - 0.22, TOP - 0.08, TOP - 0.03, z0 + 0.2, z1 - 0.2, CEIL_LIGHT, uv=0.8)
            box('ceilLightFrame', x0 + 0.17, x1 - 0.17, TOP - 0.085, TOP - 0.03, z0 + 0.15, z0 + 0.2, DARK, uv=0.8)
            box('ceilLightFrame', x0 + 0.17, x1 - 0.17, TOP - 0.085, TOP - 0.03, z1 - 0.2, z1 - 0.15, DARK, uv=0.8)
            box('ceilLightFrame', x0 + 0.17, x0 + 0.22, TOP - 0.085, TOP - 0.03, z0 + 0.15, z1 - 0.15, DARK, uv=0.8)
            box('ceilLightFrame', x1 - 0.22, x1 - 0.17, TOP - 0.085, TOP - 0.03, z0 + 0.15, z1 - 0.15, DARK, uv=0.8)

# ---------- 横の壁の上: 品書きの木札がずらり ----------
TAG_SET = 16 * 0.2  # テクスチャ 1 周ぶんの長さ
for s in (-1, 1):
    xi = s * (W - 0.015)
    za, zb = (-10.6, 2.6) if s > 0 else (2.6, -10.6)
    U = abs(zb - za) / TAG_SET
    plane('tags', [(xi, 2.78, za), (xi, 2.78, zb), (xi, 3.72, zb), (xi, 3.72, za)], TAGS, uvs=[(0, 0), (U, 0), (U, 1), (0, 1)])
    xc, xd = sorted((s * (W - 0.06), s * W))
    box('tagRail', xc, xd, 3.72, 3.8, -10.6, 2.6, DARK, uv=0.8)

# ---------- 奥の壁: 神棚と招き猫 ----------
def kamidana(x, y, z):
    box('kamiShelf', x - 0.5, x + 0.5, y, y + 0.05, z, z + 0.38, HINOKI, uv=1.5, bevel=0.008)
    for dx in (-0.42, 0.42):
        box('kamiBracket', x + dx - 0.03, x + dx + 0.03, y - 0.16, y, z, z + 0.3, HINOKI, uv=1.5)
    box('kamiBody', x - 0.18, x + 0.18, y + 0.05, y + 0.36, z + 0.05, z + 0.3, HINOKI, uv=1.5, bevel=0.006)
    box('kamiDoor', x - 0.07, x + 0.07, y + 0.08, y + 0.3, z + 0.3, z + 0.31, GOLD)
    box('kamiRoof', x - 0.26, x + 0.26, y + 0.36, y + 0.42, z + 0.02, z + 0.36, DARK, uv=1.5, bevel=0.01)
    for dx in (-0.36, 0.36):
        cyl('sakakiPot', x + dx, z + 0.2, y + 0.05, y + 0.16, 0.04, WHITE, segs=10)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.09, location=P(x + dx, y + 0.24, z + 0.2))
        bpy.context.active_object.data.materials.append(LEAF)
    # しめ縄と紙垂
    cyl('shimenawa', x, z + 0.37, y - 0.02, y + 0.0, 0.02, GOLD, segs=6)
    box('shimenawa', x - 0.5, x + 0.5, y - 0.04, y - 0.0, z + 0.38, z + 0.42, mat('rope', lin('#cdb47a'), rough=0.9))
    for dx in (-0.3, 0.0, 0.3):
        box('shide', x + dx - 0.03, x + dx + 0.03, y - 0.2, y - 0.04, z + 0.41, z + 0.415, WHITE)


def sphere(x, y, z, rx, ry, rz, material, segs=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=segs // 2, radius=1.0, location=(0, 0, 0))
    ob = bpy.context.active_object
    for v in ob.data.vertices:
        v.co.x *= rx
        v.co.y *= rz
        v.co.z *= ry
    ob.location = P(x, y, z)
    ob.data.materials.append(material)
    return ob


def maneki(x, y, z, k=1.0):
    sphere(x, y + 0.17 * k, z, 0.15 * k, 0.18 * k, 0.13 * k, WHITE)  # 体
    sphere(x, y + 0.43 * k, z + 0.01, 0.15 * k, 0.13 * k, 0.13 * k, WHITE)  # 頭
    for dx in (-0.09, 0.09):
        cyl('ear', x + dx * k, z, y + 0.51 * k, y + 0.62 * k, 0.045 * k, WHITE, segs=8, r_top=0.005)
        sphere(x + dx * 0.6 * k, y + 0.45 * k, z + 0.13 * k, 0.018 * k, 0.025 * k, 0.01 * k, BLACK, segs=8)  # 目
    cyl('collar', x, z, y + 0.29 * k, y + 0.33 * k, 0.12 * k, CUSHION, segs=16)
    sphere(x, y + 0.27 * k, z + 0.12 * k, 0.035 * k, 0.035 * k, 0.02 * k, GOLD, segs=10)  # 鈴
    sphere(x + 0.15 * k, y + 0.5 * k, z + 0.04 * k, 0.05 * k, 0.09 * k, 0.05 * k, WHITE)  # 上げた手
    box('koban', x - 0.08 * k, x + 0.08 * k, y + 0.1 * k, y + 0.22 * k, z + 0.12 * k, z + 0.14 * k, GOLD)


kamidana(-2.3, 2.8, zw + 0.1)
box('manekiShelf', 1.75, 2.75, 2.8, 2.85, zw + 0.1, zw + 0.45, HINOKI, uv=1.5, bevel=0.008)
for dx in (-0.42, 0.42):
    box('manekiBracket', 2.25 + dx - 0.03, 2.25 + dx + 0.03, 2.64, 2.8, zw + 0.1, zw + 0.4, HINOKI, uv=1.5)
maneki(2.25, 2.85, zw + 0.28)
# 縁起物のだるま
sphere(1.92, 2.98, zw + 0.28, 0.1, 0.12, 0.09, CUSHION)
sphere(1.92, 3.0, zw + 0.36, 0.06, 0.05, 0.02, WHITE, segs=10)
sphere(2.58, 2.98, zw + 0.28, 0.1, 0.12, 0.09, CUSHION)
sphere(2.58, 3.0, zw + 0.36, 0.06, 0.05, 0.02, WHITE, segs=10)

# ---------- 奥の席: 注文パネル・箸立て・粉茶 ----------
for s in (-1, 1):
    for z in SEATS[1:]:
        tz = z - 0.95
        cyl('panelArm', s * 1.12, tz, 0.0, 0.32, 0.02, CHROME, segs=8)
        cyl('panelFoot', s * 1.12, tz, 0.0, 0.02, 0.07, CHROME, segs=12)
        # 画面は座っている人の方へ少し倒す
        xb, xt = s * 1.2, s * 1.1
        box('panelBack', min(xb, xt) - 0.03, max(xb, xt) + 0.03, 0.3, 0.52, tz - 0.17, tz + 0.17, BLACK, bevel=0.01)
        plane('panelScreen', [(xb + s * 0.035, 0.31, tz + 0.15), (xb + s * 0.035, 0.31, tz - 0.15), (xt + s * 0.035, 0.51, tz - 0.15), (xt + s * 0.035, 0.51, tz + 0.15)][::(1 if s > 0 else -1)], TABLET,
              uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
        # 箸立て
        cx = s * 1.5
        cyl('hashiBox', cx, z - 0.85, 0.0, 0.2, 0.05, BLACK, segs=12)
        for k in range(5):
            a = k * 1.26
            hx, hz = cx + 0.022 * math.cos(a), z - 0.85 + 0.022 * math.sin(a)
            cyl('hashi', hx, hz, 0.1, 0.33, 0.006, HINOKI, segs=5)
        # 粉茶の缶
        cyl('chaCan', cx, z - 1.1, 0.0, 0.16, 0.045, MATCHA, segs=14)
        cyl('chaLid', cx, z - 1.1, 0.16, 0.19, 0.047, GOLD, segs=14)

# ---------- 材質ごとにまとめる(描画を軽くする) ----------
groups = {}
for ob in list(scene.collection.objects):
    if ob.type != 'MESH' or ob.name == 'BeltTop':
        continue
    groups.setdefault(ob.data.materials[0].name, []).append(ob)
for name, obs in groups.items():
    if len(obs) > 1:
        with bpy.context.temp_override(active_object=obs[0], selected_editable_objects=obs, object=obs[0]):
            bpy.ops.object.join()
    obs[0].name = 'stage_' + name

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=os.path.abspath(OUT),
    export_format='GLB',
    export_yup=True,
    export_apply=True,
    export_image_format='AUTO',
)
print('wrote', OUT)
