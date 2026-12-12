#!/usr/bin/env python3
"""空に浮かぶ島の村 — Blender をスクリプトだけで使い切るデモシーン。

外部アセットは一切使わず、地形・建物・植物・水・雲・空・アニメーション・
コンポジットまで、すべてこの 1 ファイルからプロシージャルに組み立てます。

使い方(どちらでも動きます):
  blender -b -P floating_village.py -- [オプション]
  python floating_village.py [オプション]          # pip install bpy した Python

オプション:
  --out DIR        出力先(既定: このファイルの隣の output/)
  --stills         静止画(3カメラ)をレンダリング
  --anim           ターンテーブル動画の連番をレンダリング(ffmpeg があれば mp4/gif も作る)
  --export         three.js などで使える GLB を書き出す
  --blend          .blend を保存
  --all            上の 4 つすべて
  --quick          低解像度・低サンプルで素早く確認
  --samples N      静止画のサンプル数(既定 128)
  --frames N       ターンテーブルのフレーム数(既定 120 = 24fps で 5 秒)

使っている Blender の機能:
  bmesh による手続き的モデリング / mathutils.noise による地形生成 /
  頂点グループ + ジオメトリノード(Poisson 分布で木・岩・花・麦を散布)/
  シェーダーノード(法線で草と岩を塗り分け、地層、瓦、水、滝、ボリューム雲)/
  Wireframe・Displace モジュール / シェイプキー / キーフレーム / 親子付け /
  Track To コンストレイント / 被写界深度 / 空(Sky Texture)/ Cycles /
  コンポジター(ブルーム、レンズ歪み)/ glTF 書き出し
"""
import math
import os
import random
import subprocess
import sys

import bpy  # bpy を先に読み込む(bmesh / mathutils は bpy モジュールに含まれる)
import bmesh
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = 7
random.seed(SEED)

# ---------------------------------------------------------------------------
# 引数
# ---------------------------------------------------------------------------
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]


def arg_value(name, default):
    if name in argv:
        return type(default)(argv[argv.index(name) + 1])
    return default


OUT = arg_value('--out', os.path.join(HERE, 'output'))
DO_ALL = '--all' in argv
DO_STILLS = DO_ALL or '--stills' in argv
DO_ANIM = DO_ALL or '--anim' in argv
DO_EXPORT = DO_ALL or '--export' in argv
DO_BLEND = DO_ALL or '--blend' in argv
QUICK = '--quick' in argv
SAMPLES = arg_value('--samples', 16 if QUICK else 128)
FRAMES = arg_value('--frames', 24 if QUICK else 120)
os.makedirs(OUT, exist_ok=True)

# 新規のキーフレームは等速(ループするアニメーション用)
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'

# ---------------------------------------------------------------------------
# シーンの初期化
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = 'FloatingVillage'
scene.frame_start = 1
scene.frame_end = FRAMES
scene.render.fps = 24


def new_collection(name, parent=None, exclude=False):
    col = bpy.data.collections.new(name)
    (parent or scene.collection).children.link(col)
    if exclude:
        # 散布用の原型はビューレイヤーから外す(インスタンスとしてだけ使う)
        def find(lc):
            if lc.collection == col:
                return lc
            for c in lc.children:
                r = find(c)
                if r:
                    return r
        find(bpy.context.view_layer.layer_collection).exclude = True
    return col


COL_WORLD = new_collection('Island')
COL_VILLAGE = new_collection('Village')
COL_NATURE = new_collection('Nature')
COL_SKY = new_collection('Sky')
COL_RIG = new_collection('Cameras & Lights')
COL_PROTO = new_collection('Prototypes', exclude=True)


# ---------------------------------------------------------------------------
# 便利関数
# ---------------------------------------------------------------------------
def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def gauss(x, y, cx, cy, r):
    return math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r))


def link(obj, col):
    col.objects.link(obj)
    return obj


def obj_from_bm(name, bm, col, mat=None, smooth=False, loc=(0, 0, 0), rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    if smooth:
        for f in bm.faces:
            f.smooth = True
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = rot
    if mat:
        me.materials.append(mat)
    return link(ob, col)


def box(name, size, col, mat=None, loc=(0, 0, 0), rot=(0, 0, 0), base=False):
    """size=(x,y,z)。base=True なら原点が底面中央。"""
    bm = bmesh.new()
    m = Matrix.Diagonal(Vector((size[0], size[1], size[2], 1.0)))
    if base:
        m = Matrix.Translation((0, 0, size[2] / 2)) @ m
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    return obj_from_bm(name, bm, col, mat, loc=loc, rot=rot)


def cone(name, r1, r2, depth, col, mat=None, loc=(0, 0, 0), rot=(0, 0, 0), seg=12, smooth=False, base=True):
    bm = bmesh.new()
    m = Matrix.Translation((0, 0, depth / 2)) if base else Matrix()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                          radius1=r1, radius2=r2, depth=depth, matrix=m)
    return obj_from_bm(name, bm, col, mat, smooth=smooth, loc=loc, rot=rot)


def ico(name, r, col, mat=None, loc=(0, 0, 0), sub=2, scale=(1, 1, 1), jitter=0.0, smooth=False, seed=0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    rnd = random.Random(seed)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
        if jitter:
            v.co += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * jitter * r
    return obj_from_bm(name, bm, col, mat, smooth=smooth, loc=loc)


def join(objs, name):
    """複数オブジェクトを 1 つにまとめる(マテリアルは保持)。"""
    bm = bmesh.new()
    mats = []
    for o in objs:
        me = o.data
        offset = []
        for m in me.materials:
            if m not in mats:
                mats.append(m)
            offset.append(mats.index(m))
        tmp = bmesh.new()
        tmp.from_mesh(me)
        tmp.transform(o.matrix_basis)
        for f in tmp.faces:
            f.material_index = offset[f.material_index] if offset else 0
        me2 = bpy.data.meshes.new('tmp')
        tmp.to_mesh(me2)
        tmp.free()
        bm.from_mesh(me2)
        bpy.data.meshes.remove(me2)
    col = objs[0].users_collection[0]
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o)
        if me.users == 0:
            bpy.data.meshes.remove(me)
    ob = obj_from_bm(name, bm, col)
    for m in mats:
        ob.data.materials.append(m)
    return ob


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


# ---------------------------------------------------------------------------
# マテリアル
# ---------------------------------------------------------------------------
def node_mat(name):
    m = bpy.data.materials.new(name)
    nt = m.node_tree if m.node_tree else None
    if nt is None:
        m.use_nodes = True
        nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    out.location = (600, 0)
    return m, nt, out


def simple(name, color, rough=0.6, metal=0.0, emit=None, emit_strength=0.0, transmission=0.0, alpha=1.0):
    m, nt, out = node_mat(name)
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Transmission Weight'].default_value = transmission
    b.inputs['Alpha'].default_value = alpha
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    m.diffuse_color = (*color, 1)
    return m


def varied(name, c1, c2, scale=4.0, rough=0.7, bump=0.15, coords='Object'):
    """ノイズで 2 色を混ぜた、少しだけ凹凸のある素材。"""
    m, nt, out = node_mat(name)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale
    nz.inputs['Detail'].default_value = 6
    nt.links.new(tc.outputs[coords], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*c1, 1)
    ramp.color_ramp.elements[1].color = (*c2, 1)
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[1].position = 0.65
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Roughness'].default_value = rough
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = bump
    nt.links.new(nz.outputs['Fac'], bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    m.diffuse_color = (*c1, 1)
    return m


def terrain_material():
    """上向きの面は草、横・下向きは地層の入った岩。法線の Z で塗り分ける。"""
    m, nt, out = node_mat('Terrain')
    N = nt.nodes
    L = nt.links.new
    tc = N.new('ShaderNodeTexCoord')
    geo = N.new('ShaderNodeNewGeometry')
    sep = N.new('ShaderNodeSeparateXYZ')
    L(geo.outputs['Normal'], sep.inputs[0])
    # 草/岩の境目をノイズでぎざぎざにする
    edge_noise = N.new('ShaderNodeTexNoise')
    edge_noise.inputs['Scale'].default_value = 3.0
    L(tc.outputs['Object'], edge_noise.inputs['Vector'])
    add = N.new('ShaderNodeMath')
    add.operation = 'MULTIPLY_ADD'
    L(edge_noise.outputs['Fac'], add.inputs[0])
    add.inputs[1].default_value = 0.35
    L(sep.outputs['Z'], add.inputs[2])
    mask = N.new('ShaderNodeMapRange')
    mask.inputs['From Min'].default_value = 0.78
    mask.inputs['From Max'].default_value = 0.86
    L(add.outputs[0], mask.inputs['Value'])

    # 草
    gn = N.new('ShaderNodeTexNoise')
    gn.inputs['Scale'].default_value = 0.6
    gn.inputs['Detail'].default_value = 8
    L(tc.outputs['Object'], gn.inputs['Vector'])
    gramp = N.new('ShaderNodeValToRGB')
    e = gramp.color_ramp.elements
    e[0].color = (0.05, 0.16, 0.025, 1)
    e[1].color = (0.30, 0.42, 0.06, 1)
    e.new(0.5).color = (0.12, 0.28, 0.04, 1)
    e[0].position, e[1].position = 0.3, 0.7
    L(gn.outputs['Fac'], gramp.inputs['Fac'])

    # 岩(縦方向の地層 + 細かいノイズ)
    wave = N.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'Z'
    wave.inputs['Scale'].default_value = 0.35
    wave.inputs['Distortion'].default_value = 6
    wave.inputs['Detail'].default_value = 4
    L(tc.outputs['Object'], wave.inputs['Vector'])
    rramp = N.new('ShaderNodeValToRGB')
    e = rramp.color_ramp.elements
    e[0].color = (0.16, 0.10, 0.07, 1)
    e[1].color = (0.48, 0.36, 0.26, 1)
    e.new(0.55).color = (0.30, 0.20, 0.13, 1)
    L(wave.outputs['Fac'], rramp.inputs['Fac'])
    rn = N.new('ShaderNodeTexNoise')
    rn.inputs['Scale'].default_value = 6
    rn.inputs['Detail'].default_value = 10
    L(tc.outputs['Object'], rn.inputs['Vector'])
    rmix = N.new('ShaderNodeMix')
    rmix.data_type = 'RGBA'
    rmix.blend_type = 'MULTIPLY'
    rmix.inputs['Factor'].default_value = 0.6
    L(rramp.outputs['Color'], rmix.inputs['A'])
    L(rn.outputs['Color'], rmix.inputs['B'])

    mix = N.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    L(mask.outputs['Result'], mix.inputs['Factor'])
    L(rmix.outputs['Result'], mix.inputs['A'])
    L(gramp.outputs['Color'], mix.inputs['B'])

    rough = N.new('ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = 0.85
    rough.inputs['To Max'].default_value = 0.65
    L(mask.outputs['Result'], rough.inputs['Value'])

    bump = N.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.6
    bmix = N.new('ShaderNodeMath')
    bmix.operation = 'ADD'
    L(wave.outputs['Fac'], bmix.inputs[0])
    L(rn.outputs['Fac'], bmix.inputs[1])
    L(bmix.outputs[0], bump.inputs['Height'])

    b = N.new('ShaderNodeBsdfPrincipled')
    L(mix.outputs['Result'], b.inputs['Base Color'])
    L(rough.outputs['Result'], b.inputs['Roughness'])
    L(bump.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Sheen Weight'].default_value = 0.3   # 草のふんわり感
    L(b.outputs[0], out.inputs['Surface'])
    m.diffuse_color = (0.2, 0.35, 0.08, 1)
    return m


def roof_material(name, c1, c2):
    """瓦の段々(Wave テクスチャ)を色とバンプで表現。"""
    m, nt, out = node_mat(name)
    N, L = nt.nodes, nt.links.new
    tc = N.new('ShaderNodeTexCoord')
    w = N.new('ShaderNodeTexWave')
    w.bands_direction = 'Z'
    w.inputs['Scale'].default_value = 9
    w.inputs['Distortion'].default_value = 0.5
    L(tc.outputs['Object'], w.inputs['Vector'])
    nz = N.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 12
    L(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*c1, 1)
    ramp.color_ramp.elements[1].color = (*c2, 1)
    L(nz.outputs['Fac'], ramp.inputs['Fac'])
    b = N.new('ShaderNodeBsdfPrincipled')
    b.inputs['Roughness'].default_value = 0.55
    L(ramp.outputs['Color'], b.inputs['Base Color'])
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.5
    L(w.outputs['Fac'], bp.inputs['Height'])
    L(bp.outputs['Normal'], b.inputs['Normal'])
    L(b.outputs[0], out.inputs['Surface'])
    m.diffuse_color = (*c1, 1)
    return m


def water_material():
    m, nt, out = node_mat('Water')
    N, L = nt.nodes, nt.links.new
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping')
    L(tc.outputs['Object'], mp.inputs['Vector'])
    nz = N.new('ShaderNodeTexNoise')
    nz.noise_dimensions = '4D'
    nz.inputs['Scale'].default_value = 2.5
    nz.inputs['Detail'].default_value = 4
    L(mp.outputs['Vector'], nz.inputs['Vector'])
    # 4D ノイズの W をアニメーションさせて水面を揺らす
    nz.inputs['W'].keyframe_insert('default_value', frame=1)
    nz.inputs['W'].default_value = 2.0
    nz.inputs['W'].keyframe_insert('default_value', frame=FRAMES + 1)
    nz.inputs['W'].default_value = 0.0
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.12
    L(nz.outputs['Fac'], bp.inputs['Height'])
    b = N.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (0.10, 0.45, 0.48, 1)
    b.inputs['Roughness'].default_value = 0.03
    b.inputs['IOR'].default_value = 1.33
    b.inputs['Transmission Weight'].default_value = 0.55
    L(bp.outputs['Normal'], b.inputs['Normal'])
    vol = N.new('ShaderNodeVolumeAbsorption')
    vol.inputs['Color'].default_value = (0.3, 0.75, 0.7, 1)
    vol.inputs['Density'].default_value = 0.25
    L(b.outputs[0], out.inputs['Surface'])
    L(vol.outputs[0], out.inputs['Volume'])
    m.diffuse_color = (0.1, 0.4, 0.45, 1)
    return m


def waterfall_material():
    """流れ落ちる白い筋:引き伸ばしたノイズを縦にスクロールさせる。"""
    m, nt, out = node_mat('Waterfall')
    N, L = nt.nodes, nt.links.new
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (6.0, 0.6, 1.0)
    L(tc.outputs['UV'], mp.inputs['Vector'])
    mp.inputs['Location'].default_value = (0, 0, 0)
    mp.inputs['Location'].keyframe_insert('default_value', frame=1)
    mp.inputs['Location'].default_value = (0, 6.0, 0)
    mp.inputs['Location'].keyframe_insert('default_value', frame=FRAMES + 1)
    nz = N.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 3
    nz.inputs['Detail'].default_value = 8
    L(mp.outputs['Vector'], nz.inputs['Vector'])
    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.38
    ramp.color_ramp.elements[1].position = 0.62
    L(nz.outputs['Fac'], ramp.inputs['Fac'])
    # 端をフェードアウト(UV の X)
    sep = N.new('ShaderNodeSeparateXYZ')
    L(tc.outputs['UV'], sep.inputs[0])
    fade = N.new('ShaderNodeMath')
    fade.operation = 'PINGPONG'
    fade.inputs[1].default_value = 0.5
    L(sep.outputs['X'], fade.inputs[0])
    fade2 = N.new('ShaderNodeMapRange')
    fade2.inputs['From Min'].default_value = 0.0
    fade2.inputs['From Max'].default_value = 0.2
    L(fade.outputs[0], fade2.inputs['Value'])
    alpha = N.new('ShaderNodeMath')
    alpha.operation = 'MULTIPLY'
    L(ramp.outputs['Color'], alpha.inputs[0])
    L(fade2.outputs['Result'], alpha.inputs[1])
    b = N.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (0.85, 0.95, 1.0, 1)
    b.inputs['Roughness'].default_value = 0.2
    b.inputs['Emission Color'].default_value = (0.7, 0.85, 1.0, 1)
    b.inputs['Emission Strength'].default_value = 0.25
    L(alpha.outputs[0], b.inputs['Alpha'])
    L(b.outputs[0], out.inputs['Surface'])
    m.diffuse_color = (0.8, 0.9, 1, 0.6)
    try:
        m.surface_render_method = 'BLENDED'
    except Exception:
        pass
    return m


def cloud_material(density=1.2, tint=(1.0, 0.92, 0.88)):
    """オブジェクト座標の中心からの距離 × ノイズで、もこもこした雲の密度を作る。"""
    m, nt, out = node_mat('Cloud')
    N, L = nt.nodes, nt.links.new
    tc = N.new('ShaderNodeTexCoord')
    ln = N.new('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    L(tc.outputs['Object'], ln.inputs[0])
    nz = N.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 2.2
    nz.inputs['Detail'].default_value = 6
    nz.inputs['Roughness'].default_value = 0.6
    L(tc.outputs['Object'], nz.inputs['Vector'])
    sub = N.new('ShaderNodeMath')
    sub.operation = 'SUBTRACT'
    sub.inputs[0].default_value = 1.0
    L(ln.outputs['Value'], sub.inputs[1])
    mul = N.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY_ADD'
    L(nz.outputs['Fac'], mul.inputs[0])
    mul.inputs[1].default_value = 0.9
    L(sub.outputs[0], mul.inputs[2])
    mr = N.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.75
    mr.inputs['From Max'].default_value = 1.05
    mr.inputs['To Max'].default_value = density
    L(mul.outputs[0], mr.inputs['Value'])
    pv = N.new('ShaderNodeVolumePrincipled')
    pv.inputs['Color'].default_value = (*tint, 1)
    pv.inputs['Anisotropy'].default_value = 0.3
    # 多重散乱の明るさを、密度に比例した弱い発光でごまかす(volume bounce 0 でも白く見える)
    pv.inputs['Emission Color'].default_value = (1.0, 0.86, 0.78, 1)
    em = N.new('ShaderNodeMath')
    em.operation = 'MULTIPLY'
    em.inputs[1].default_value = 0.35
    L(mr.outputs['Result'], em.inputs[0])
    L(em.outputs[0], pv.inputs['Emission Strength'])
    L(mr.outputs['Result'], pv.inputs['Density'])
    L(pv.outputs[0], out.inputs['Volume'])
    return m


def ball_material():
    """バレーボール風の 3 色ストライプ(球の Z を Wave で塗り分け)。"""
    m, nt, out = node_mat('Ball')
    N, L = nt.nodes, nt.links.new
    tc = N.new('ShaderNodeTexCoord')
    w = N.new('ShaderNodeTexWave')
    w.bands_direction = 'Z'
    w.inputs['Scale'].default_value = 0.8
    L(tc.outputs['Object'], w.inputs['Vector'])
    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'CONSTANT'
    e = ramp.color_ramp.elements
    e[0].color = (0.95, 0.75, 0.05, 1)
    e[1].position = 0.66
    e[1].color = (0.05, 0.2, 0.7, 1)
    e.new(0.33).color = (0.95, 0.95, 0.95, 1)
    L(w.outputs['Fac'], ramp.inputs['Fac'])
    b = N.new('ShaderNodeBsdfPrincipled')
    b.inputs['Roughness'].default_value = 0.35
    L(ramp.outputs['Color'], b.inputs['Base Color'])
    L(b.outputs[0], out.inputs['Surface'])
    return m


MAT = {
    'terrain': terrain_material(),
    'plaster': varied('Plaster', (0.85, 0.80, 0.70), (0.95, 0.92, 0.85), scale=8, bump=0.05),
    'plaster2': varied('Plaster Pink', (0.85, 0.65, 0.58), (0.95, 0.78, 0.70), scale=8, bump=0.05),
    'plaster3': varied('Plaster Blue', (0.55, 0.68, 0.78), (0.70, 0.80, 0.88), scale=8, bump=0.05),
    'wood': varied('Wood', (0.18, 0.10, 0.05), (0.32, 0.19, 0.09), scale=14, bump=0.1),
    'wood_light': varied('Wood Light', (0.45, 0.30, 0.15), (0.62, 0.44, 0.24), scale=14, bump=0.1),
    'stone': varied('Stone', (0.30, 0.29, 0.27), (0.55, 0.53, 0.50), scale=6, bump=0.4),
    'roof_red': roof_material('Roof Red', (0.45, 0.08, 0.04), (0.70, 0.18, 0.08)),
    'roof_blue': roof_material('Roof Blue', (0.07, 0.15, 0.35), (0.15, 0.28, 0.55)),
    'roof_orange': roof_material('Roof Orange', (0.65, 0.30, 0.06), (0.85, 0.45, 0.12)),
    'roof_green': roof_material('Roof Green', (0.10, 0.25, 0.12), (0.20, 0.40, 0.20)),
    'window': simple('Window Glow', (1.0, 0.65, 0.3), rough=0.2, emit=(1.0, 0.55, 0.2), emit_strength=6.0),
    'lamp': simple('Lamp Glow', (1.0, 0.7, 0.35), emit=(1.0, 0.6, 0.25), emit_strength=20.0),
    'leaf': varied('Leaves', (0.07, 0.22, 0.03), (0.22, 0.42, 0.06), scale=3, bump=0.3),
    'leaf_autumn': varied('Leaves Autumn', (0.55, 0.18, 0.03), (0.85, 0.45, 0.06), scale=3, bump=0.3),
    'pine': varied('Pine', (0.02, 0.12, 0.06), (0.06, 0.22, 0.10), scale=4, bump=0.3),
    'bark': simple('Bark', (0.20, 0.12, 0.07), rough=0.9),
    'rock': varied('Rock', (0.28, 0.27, 0.26), (0.50, 0.48, 0.45), scale=5, bump=0.5),
    'water': water_material(),
    'waterfall': waterfall_material(),
    'sand': varied('Sand', (0.75, 0.62, 0.40), (0.88, 0.78, 0.58), scale=30, bump=0.2),
    'soil': varied('Soil', (0.12, 0.07, 0.04), (0.25, 0.15, 0.08), scale=20, bump=0.5),
    'wheat': varied('Wheat', (0.70, 0.50, 0.12), (0.92, 0.75, 0.30), scale=10, bump=0.1),
    'white': simple('White Paint', (0.92, 0.92, 0.9), rough=0.5),
    'net': simple('Net', (0.95, 0.95, 0.95), rough=0.7),
    'ball': ball_material(),
    'metal': simple('Iron', (0.15, 0.15, 0.16), rough=0.35, metal=1.0),
    'cloud': cloud_material(),
    'cloud_sea': varied('Cloud Sea', (0.80, 0.74, 0.80), (1.0, 0.95, 0.92), scale=0.05, rough=1.0, bump=0.3,
                        coords='Object'),
    'bird': simple('Bird', (0.08, 0.08, 0.1), rough=0.8),
    'flower_r': simple('Flower Red', (0.85, 0.08, 0.10), rough=0.5),
    'flower_y': simple('Flower Yellow', (0.95, 0.80, 0.10), rough=0.5),
    'flower_w': simple('Flower White', (0.95, 0.95, 0.95), rough=0.5),
    'flower_p': simple('Flower Purple', (0.45, 0.15, 0.75), rough=0.5),
    'grass_blade': simple('Grass Blade', (0.12, 0.32, 0.04), rough=0.6),
    'cloth': varied('Cloth', (0.75, 0.70, 0.60), (0.90, 0.86, 0.78), scale=40, bump=0.05),
}

# ---------------------------------------------------------------------------
# 地形
# ---------------------------------------------------------------------------
R = 9.0           # 島の半径
DEPTH = 9.5       # 島の下側(岩)の深さ
POND = Vector((3.6, -2.7))
POND_R = 1.9
WINDMILL = Vector((-4.6, 4.1))
FIELD_C = Vector((4.6, 4.0))
FIELD_SIZE = (3.6, 2.8)
FIELD_ROT = math.radians(18)
COURT_C = Vector((-3.4, -4.4))
COURT_ROT = math.radians(-25)
PLAZA = Vector((-0.4, 0.2))

STREAM_DIR = POND.normalized()
WATER_LEVEL = None  # 後で計算


def edge_scale(theta, seed=0.0):
    """島の輪郭をでこぼこにする(角度ごとの半径倍率)。"""
    p = Vector((math.cos(theta) * 1.6, math.sin(theta) * 1.6, 3.1 + seed))
    return 1.0 + 0.10 * noise.fractal(p, 1.0, 2.0, 3)


def dist_to_segment(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (a + ab * t - p).length


def base_height(x, y):
    v = 0.30 * noise.fractal(Vector((x * 0.16, y * 0.16, 1.7)), 1.0, 2.0, 4)
    v += 1.7 * gauss(x, y, WINDMILL.x, WINDMILL.y, 2.6)       # 風車の丘
    v += 0.7 * gauss(x, y, -6.0, -1.0, 2.0)                   # 西の小丘
    v += 0.5 * gauss(x, y, 1.0, 6.5, 2.0)
    f = gauss(x, y, PLAZA.x, PLAZA.y, 3.6)                    # 村の中心は平らに
    v = lerp(v, 0.12, 0.85 * f)
    return v


def height(x, y):
    """島の上面の高さ(建物などの配置にも使う)。"""
    v = base_height(x, y)
    for c, r in ((FIELD_C, 2.8), (COURT_C, 2.4)):   # 畑とコートは平らに
        w = smoothstep(r + 1.0, r, (Vector((x, y)) - c).length)
        if w > 0:
            v = lerp(v, base_height(c.x, c.y), w)
    # 池のくぼみ
    d = (Vector((x, y)) - POND).length
    v -= 0.9 * smoothstep(POND_R + 0.5, 0.0, d)
    # 池からふちへ流れる小川の溝
    if WATER_LEVEL is not None:
        ds = dist_to_segment(Vector((x, y)), POND, POND + STREAM_DIR * 12)
        m = smoothstep(0.65, 0.3, ds) * smoothstep(POND_R - 0.4, POND_R + 0.3, d)
        v = lerp(v, min(v, WATER_LEVEL - 0.12), m)
    return v


def rim_drop(rr):
    return -0.6 * smoothstep(0.86, 1.0, rr) ** 1.5


def make_island(name, radius, depth, center=(0, 0, 0), sub=6, seed=0.0, hfunc=None, scatter_fn=None):
    """アイコスフィアを、上半分は平らな地面・下半分は垂れ下がる岩に変形して浮島を作る。"""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    hfunc = hfunc or (lambda x, y: 0.15 * noise.noise(Vector((x * 0.5 + seed, y * 0.5, seed))))
    top_verts = []
    for v in bm.verts:
        x, y, z = v.co
        rr = math.hypot(x, y)
        th = math.atan2(y, x)
        es = edge_scale(th, seed) * radius
        if z >= 0:
            px, py = x * es, y * es
            pz = hfunc(px, py) + rim_drop(rr)
            v.co = Vector((px, py, pz))
            top_verts.append((v.index, px, py, rr))
        else:
            t = -z
            ex, ey = math.cos(th) * es, math.sin(th) * es
            z0 = hfunc(ex, ey) + rim_drop(1.0)
            k = (1 - 0.30 * t) * rr
            px, py = ex * k, ey * k
            pz = z0 - depth * (t ** 1.15)
            # 岩肌:縦に伸びたノイズ + 細かいノイズで外側へ押し出す
            p = Vector((px * 0.35 + seed, py * 0.35, pz * 0.10))
            dr = 0.9 * noise.fractal(p, 1.0, 2.0, 4) + 0.35 * noise.fractal(Vector((px, py, pz)) * 0.9, 0.8, 2.0, 3)
            dr *= smoothstep(0.0, 0.12, t) * radius / 9.0
            rad = Vector((px, py, 0))
            if rad.length > 1e-6:
                rad.normalize()
            v.co = Vector((px, py, pz)) + rad * dr * 1.4 + Vector((0, 0, dr * 0.4))
            v.co.z = min(v.co.z, z0 - 0.02)
    bm.verts.index_update()
    ob = obj_from_bm(name, bm, COL_WORLD, MAT['terrain'], smooth=True, loc=center)
    # 散布マスク(頂点グループ)
    vg_trees = ob.vertex_groups.new(name='trees')
    vg_flowers = ob.vertex_groups.new(name='flowers')
    vg_rocks = ob.vertex_groups.new(name='rocks')
    for idx, px, py, rr in top_verts:
        if scatter_fn:
            wt, wf, wr = scatter_fn(px, py, rr)
        else:
            wt = wf = smoothstep(0.92, 0.6, rr)
            wr = wt * 0.5
        if wt > 0:
            vg_trees.add([idx], wt, 'REPLACE')
        if wf > 0:
            vg_flowers.add([idx], wf, 'REPLACE')
        if wr > 0:
            vg_rocks.add([idx], wr, 'REPLACE')
    return ob


# ---------------------------------------------------------------------------
# 散布の原型(ジオメトリノードでインスタンス化する)
# ---------------------------------------------------------------------------
COL_TREES = new_collection('Proto Trees', COL_PROTO)
COL_ROCKS = new_collection('Proto Rocks', COL_PROTO)
COL_FLOWERS = new_collection('Proto Flowers', COL_PROTO)
COL_WHEAT = new_collection('Proto Wheat', COL_PROTO)


def proto_round_tree(i, leaf):
    rnd = random.Random(100 + i)
    parts = [cone(f't{i}trunk', 0.10, 0.06, 0.9, COL_TREES, MAT['bark'], seg=7)]
    for k in range(3):
        r = rnd.uniform(0.38, 0.55)
        parts.append(ico(f't{i}c{k}', r, COL_TREES, leaf, sub=1, jitter=0.12, seed=i * 10 + k,
                         loc=(rnd.uniform(-0.25, 0.25), rnd.uniform(-0.25, 0.25), 0.95 + rnd.uniform(-0.1, 0.35))))
    return join(parts, f'Tree Round {i}')


def proto_pine(i):
    rnd = random.Random(200 + i)
    parts = [cone(f'p{i}trunk', 0.09, 0.06, 0.6, COL_TREES, MAT['bark'], seg=6)]
    z = 0.35
    r = rnd.uniform(0.6, 0.75)
    for k in range(3):
        h = 0.9 - k * 0.15
        parts.append(cone(f'p{i}c{k}', r, 0.0, h, COL_TREES, MAT['pine'], seg=8, loc=(0, 0, z)))
        z += h * 0.5
        r *= 0.72
    return join(parts, f'Tree Pine {i}')


def proto_bush(i):
    rnd = random.Random(300 + i)
    parts = []
    for k in range(3):
        parts.append(ico(f'b{i}{k}', rnd.uniform(0.22, 0.32), COL_TREES, MAT['leaf'], sub=1, jitter=0.15,
                         seed=300 + i * 7 + k, scale=(1, 1, 0.75),
                         loc=(rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2), 0.15)))
    return join(parts, f'Bush {i}')


for i in range(3):
    proto_round_tree(i, MAT['leaf'])
proto_round_tree(3, MAT['leaf_autumn'])
for i in range(3):
    proto_pine(i)
for i in range(2):
    proto_bush(i)
for i in range(4):
    ico(f'Rock {i}', 0.3, COL_ROCKS, MAT['rock'], sub=1, jitter=0.25, seed=400 + i, scale=(1.2, 1.0, 0.6),
        loc=(0, 0, 0.05))


def proto_flower(name, mat):
    stem = cone(name + 's', 0.008, 0.008, 0.18, COL_FLOWERS, MAT['grass_blade'], seg=4)
    head = ico(name + 'h', 0.045, COL_FLOWERS, mat, sub=1, loc=(0, 0, 0.19), scale=(1, 1, 0.6))
    return join([stem, head], name)


def proto_grass(name, n=5, seed=0):
    rnd = random.Random(seed)
    bm = bmesh.new()
    for k in range(n):
        a = rnd.uniform(0, math.tau)
        h = rnd.uniform(0.15, 0.3)
        lean = rnd.uniform(0.03, 0.08)
        d = Vector((math.cos(a), math.sin(a), 0))
        s = Vector((-d.y, d.x, 0)) * 0.015
        v1 = bm.verts.new(-s)
        v2 = bm.verts.new(s)
        v3 = bm.verts.new(d * lean + Vector((0, 0, h)))
        bm.faces.new((v1, v2, v3))
    return obj_from_bm(name, bm, COL_FLOWERS, MAT['grass_blade'])


for k, m in (('r', 'flower_r'), ('y', 'flower_y'), ('w', 'flower_w'), ('p', 'flower_p')):
    proto_flower(f'Flower {k}', MAT[m])
for k in range(4):
    proto_grass(f'Grass {k}', seed=k)


def proto_wheat():
    stalk = cone('ws', 0.008, 0.006, 0.55, COL_WHEAT, MAT['wheat'], seg=4)
    head = ico('wh', 0.03, COL_WHEAT, MAT['wheat'], sub=1, loc=(0, 0, 0.6), scale=(1, 1, 3.2))
    return join([stalk, head], 'Wheat')


proto_wheat()


# ---------------------------------------------------------------------------
# ジオメトリノード:頂点グループを密度にして Poisson 分布で散布
# ---------------------------------------------------------------------------
def build_scatter_group(layers, name='Scatter'):
    ng = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    try:
        ng.is_modifier = True
    except Exception:
        pass
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = ng.nodes, ng.links.new
    gi = N.new('NodeGroupInput')
    go = N.new('NodeGroupOutput')
    gi.location = (-1200, 0)
    go.location = (900, 0)
    joinn = N.new('GeometryNodeJoinGeometry')
    joinn.location = (650, 0)
    L(gi.outputs[0], joinn.inputs[0])
    for li, lay in enumerate(layers):
        y = -li * 450
        if lay.get('points_input'):
            pts_socket = gi.outputs[0]
        else:
            na = N.new('GeometryNodeInputNamedAttribute')
            na.data_type = 'FLOAT'
            na.inputs['Name'].default_value = lay['attr']
            na.location = (-1000, y - 200)
            dist = N.new('GeometryNodeDistributePointsOnFaces')
            dist.distribute_method = 'POISSON'
            dist.location = (-750, y)
            L(gi.outputs[0], dist.inputs['Mesh'])
            dist.inputs['Distance Min'].default_value = lay['dist']
            dist.inputs['Density Max'].default_value = lay['density']
            dist.inputs['Seed'].default_value = lay.get('seed', li)
            L(na.outputs['Attribute'], dist.inputs['Density Factor'])
            pts_socket = dist.outputs['Points']
        ci = N.new('GeometryNodeCollectionInfo')
        ci.location = (-500, y - 250)
        ci.inputs['Collection'].default_value = lay['col']
        ci.inputs['Separate Children'].default_value = True
        ci.inputs['Reset Children'].default_value = True
        n_children = len(lay['col'].objects)
        ridx = N.new('FunctionNodeRandomValue')
        ridx.data_type = 'INT'
        ridx.location = (-500, y - 450)
        for s in ridx.inputs:
            if s.name == 'Min' and s.type == 'INT':
                s.default_value = 0
            if s.name == 'Max' and s.type == 'INT':
                s.default_value = n_children - 1
            if s.name == 'Seed':
                s.default_value = 11 + li
        rrot = N.new('FunctionNodeRandomValue')
        rrot.data_type = 'FLOAT_VECTOR'
        rrot.location = (-500, y - 650)
        tilt = lay.get('tilt', 0.06)
        for s in rrot.inputs:
            if s.name == 'Min' and s.type == 'VECTOR':
                s.default_value = (-tilt, -tilt, 0)
            if s.name == 'Max' and s.type == 'VECTOR':
                s.default_value = (tilt, tilt, math.tau)
            if s.name == 'Seed':
                s.default_value = 21 + li
        rsc = N.new('FunctionNodeRandomValue')
        rsc.data_type = 'FLOAT'
        rsc.location = (-500, y - 850)
        for s in rsc.inputs:
            if s.name == 'Min' and s.type == 'VALUE':
                s.default_value = lay['scale'][0]
            if s.name == 'Max' and s.type == 'VALUE':
                s.default_value = lay['scale'][1]
            if s.name == 'Seed':
                s.default_value = 31 + li

        def out_of(n, t):
            return next(o for o in n.outputs if o.type == t and o.enabled)

        iop = N.new('GeometryNodeInstanceOnPoints')
        iop.location = (-150, y)
        L(pts_socket, iop.inputs['Points'])
        L(ci.outputs[0], iop.inputs['Instance'])
        iop.inputs['Pick Instance'].default_value = True
        L(out_of(ridx, 'INT'), iop.inputs['Instance Index'])
        e2r = N.new('FunctionNodeEulerToRotation')
        e2r.location = (-300, y - 650)
        L(out_of(rrot, 'VECTOR'), e2r.inputs[0])
        L(e2r.outputs[0], iop.inputs['Rotation'])
        L(out_of(rsc, 'VALUE'), iop.inputs['Scale'])
        real = N.new('GeometryNodeRealizeInstances')
        real.location = (150, y)
        L(iop.outputs[0], real.inputs[0])
        L(real.outputs[0], joinn.inputs[0])
    L(joinn.outputs[0], go.inputs[0])
    return ng


def add_scatter(ob, layers, name):
    mod = ob.modifiers.new(name, 'NODES')
    mod.node_group = build_scatter_group(layers, name)
    return mod


# ---------------------------------------------------------------------------
# 建物・小物
# ---------------------------------------------------------------------------
def roof_prism(name, w, d, h, over, col, mat):
    """切妻屋根(三角柱)。厚みを持たせ、軒を出す。"""
    W, D = w / 2 + over, d / 2 + over
    t = 0.08
    bm = bmesh.new()
    outer = [(-W, -D, 0), (W, -D, 0), (0, -D, h), (-W, D, 0), (W, D, 0), (0, D, h)]
    inner = [(-W + t, -D, -t * 0.6), (W - t, -D, -t * 0.6), (0, -D, h - t * 1.2),
             (-W + t, D, -t * 0.6), (W - t, D, -t * 0.6), (0, D, h - t * 1.2)]
    vo = [bm.verts.new(p) for p in outer]
    vi = [bm.verts.new(p) for p in inner]
    # 外側の 2 面
    bm.faces.new((vo[0], vo[3], vo[5], vo[2]))
    bm.faces.new((vo[1], vo[2], vo[5], vo[4]))
    # 内側
    bm.faces.new((vi[2], vi[5], vi[3], vi[0]))
    bm.faces.new((vi[4], vi[5], vi[2], vi[1]))
    # 軒先・妻側の縁
    bm.faces.new((vo[0], vi[0], vi[3], vo[3]))
    bm.faces.new((vo[4], vi[4], vi[1], vo[1]))
    bm.faces.new((vo[0], vo[2], vi[2], vi[0]))
    bm.faces.new((vo[2], vo[1], vi[1], vi[2]))
    bm.faces.new((vo[3], vi[3], vi[5], vo[5]))
    bm.faces.new((vo[5], vi[5], vi[4], vo[4]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(name, bm, col, mat)


def gable(name, w, d, h, col, mat):
    """壁の上の三角部分(妻壁)。"""
    bm = bmesh.new()
    pts = [(-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (0, -d / 2, h), (-w / 2, d / 2, 0), (w / 2, d / 2, 0), (0, d / 2, h)]
    v = [bm.verts.new(p) for p in pts]
    bm.faces.new((v[0], v[1], v[2]))
    bm.faces.new((v[5], v[4], v[3]))
    bm.faces.new((v[0], v[3], v[4], v[1]))
    bm.faces.new((v[1], v[4], v[5], v[2]))
    bm.faces.new((v[2], v[5], v[3], v[0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(name, bm, col, mat)


def ground_min(cx, cy, rx, ry, rot):
    c, s = math.cos(rot), math.sin(rot)
    zs = []
    for ix in (-1, 0, 1):
        for iy in (-1, 0, 1):
            lx, ly = ix * rx, iy * ry
            zs.append(height(cx + lx * c - ly * s, cy + lx * s + ly * c))
    return min(zs), max(zs)


HOUSE_SPOTS = []


HOUSE_SCALE = 0.85


def face_plaza(x, y, jitter=0.0):
    """ドア(ローカル -Y)が広場を向く回転角。"""
    d = PLAZA - Vector((x, y))
    return math.atan2(d.x, -d.y) + jitter


def house(name, x, y, rot, w=1.8, d=2.4, h=1.5, wall='plaster', roof='roof_red', floors=1, chimney=True):
    w, d, h = w * HOUSE_SCALE, d * HOUSE_SCALE, h * HOUSE_SCALE
    HOUSE_SPOTS.append((Vector((x, y)), max(w, d) * 0.75 + 0.6))
    zmin, zmax = ground_min(x, y, w / 2 + 0.2, d / 2 + 0.2, rot)
    root = bpy.data.objects.new(name, None)
    root.empty_display_size = 0.5
    link(root, COL_VILLAGE)
    root.location = (x, y, zmax)
    root.rotation_euler = (0, 0, rot)
    parts = []
    found_h = zmax - zmin + 0.6
    parts.append(box(name + ' Foundation', (w + 0.2, d + 0.2, found_h), COL_VILLAGE, MAT['stone'],
                     loc=(0, 0, -found_h + 0.15), base=True))
    H = h * floors
    parts.append(box(name + ' Walls', (w, d, H), COL_VILLAGE, MAT[wall], loc=(0, 0, 0.15), base=True))
    gh = w * 0.42
    parts.append(gable(name + ' Gable', w, d, gh, COL_VILLAGE, MAT[wall]))
    parts[-1].location = (0, 0, 0.15 + H)
    r = roof_prism(name + ' Roof', w, d, gh + 0.05, 0.28, COL_VILLAGE, MAT[roof])
    r.location = (0, 0, 0.15 + H - 0.05)
    parts.append(r)
    # 柱・梁(ハーフティンバー風)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box(name + ' Post', (0.12, 0.12, H), COL_VILLAGE, MAT['wood'],
                             loc=(sx * w / 2, sy * d / 2, 0.15), base=True))
    for f in range(1, floors + 1):
        zz = 0.15 + h * f - 0.06
        parts.append(box(name + ' Beam', (w + 0.04, 0.1, 0.1), COL_VILLAGE, MAT['wood'], loc=(0, -d / 2 - 0.02, zz)))
        parts.append(box(name + ' Beam', (w + 0.04, 0.1, 0.1), COL_VILLAGE, MAT['wood'], loc=(0, d / 2 + 0.02, zz)))
        parts.append(box(name + ' Beam', (0.1, d + 0.04, 0.1), COL_VILLAGE, MAT['wood'], loc=(-w / 2 - 0.02, 0, zz)))
        parts.append(box(name + ' Beam', (0.1, d + 0.04, 0.1), COL_VILLAGE, MAT['wood'], loc=(w / 2 + 0.02, 0, zz)))
    # ドア(-Y 側が正面)
    parts.append(box(name + ' Door', (0.5, 0.08, 0.9), COL_VILLAGE, MAT['wood'], loc=(0, -d / 2 - 0.02, 0.15), base=True))
    parts.append(box(name + ' Step', (0.8, 0.35, 0.12), COL_VILLAGE, MAT['stone'], loc=(0, -d / 2 - 0.2, 0.06)))
    # 窓(光る)+ 窓枠
    for f in range(floors):
        zz = 0.15 + h * f + h * 0.55
        for sx in (-1, 1):
            if f == 0:
                parts.append(box(name + ' Win', (0.32, 0.06, 0.38), COL_VILLAGE, MAT['window'],
                                 loc=(sx * w * 0.3, -d / 2 - 0.01, zz)))
                parts.append(box(name + ' Sill', (0.42, 0.12, 0.05), COL_VILLAGE, MAT['wood'],
                                 loc=(sx * w * 0.3, -d / 2 - 0.04, zz - 0.21)))
            else:
                parts.append(box(name + ' Win', (0.32, 0.06, 0.38), COL_VILLAGE, MAT['window'],
                                 loc=(sx * w * 0.25, -d / 2 - 0.01, zz)))
            parts.append(box(name + ' Win', (0.32, 0.06, 0.38), COL_VILLAGE, MAT['window'],
                             loc=(sx * w * 0.25, d / 2 + 0.01, zz)))
        for sy in (-1, 1):
            parts.append(box(name + ' Win', (0.06, 0.32, 0.38), COL_VILLAGE, MAT['window'],
                             loc=(-w / 2 - 0.01, sy * d * 0.25, zz)))
            parts.append(box(name + ' Win', (0.06, 0.32, 0.38), COL_VILLAGE, MAT['window'],
                             loc=(w / 2 + 0.01, sy * d * 0.25, zz)))
    if chimney:
        cz = 0.15 + H + gh * 0.4
        parts.append(box(name + ' Chimney', (0.3, 0.3, gh + 0.2), COL_VILLAGE, MAT['stone'],
                         loc=(w * 0.22, d * 0.25, cz), base=True))
    ob = join(parts, name + ' Mesh')
    ob.parent = root
    return root


def windmill(x, y):
    HOUSE_SPOTS.append((Vector((x, y)), 1.8))
    zmin, zmax = ground_min(x, y, 1.1, 1.1, 0)
    root = bpy.data.objects.new('Windmill', None)
    link(root, COL_VILLAGE)
    root.location = (x, y, zmin)
    face = math.atan2(-y, -x) - math.pi / 2 + 0.6   # 村の方を向く
    root.rotation_euler = (0, 0, face)
    parts = [
        cone('wm base', 1.25, 1.2, 0.5 + zmax - zmin, COL_VILLAGE, MAT['stone'], seg=16, loc=(0, 0, -0.2)),
        cone('wm tower', 1.05, 0.7, 3.6, COL_VILLAGE, MAT['plaster'], seg=16, loc=(0, 0, 0.3 + zmax - zmin)),
    ]
    top = 3.9 + zmax - zmin
    parts.append(cone('wm cap', 0.85, 0.0, 1.0, COL_VILLAGE, MAT['roof_red'], seg=16, loc=(0, 0, top)))
    parts.append(box('wm door', (0.55, 0.1, 1.0), COL_VILLAGE, MAT['wood'], loc=(0, -1.0, 0.3 + zmax - zmin), base=True,
                     rot=(math.radians(-6), 0, 0)))
    for z in (1.4, 2.6):
        parts.append(box('wm win', (0.3, 0.08, 0.4), COL_VILLAGE, MAT['window'], loc=(0, -0.98 + z * 0.08, z + zmax - zmin),
                         rot=(math.radians(-6), 0, 0)))
    body = join(parts, 'Windmill Body')
    body.parent = root
    # 羽根(ハブを回す)
    hub = bpy.data.objects.new('Windmill Hub', None)
    link(hub, COL_VILLAGE)
    hub.parent = root
    hub.location = (0, -0.95, top + 0.15)
    hub.rotation_mode = 'XYZ'
    blade_parts = [cone('hubc', 0.18, 0.12, 0.35, COL_VILLAGE, MAT['wood'], seg=10, rot=(math.radians(90), 0, 0))]
    for k in range(4):
        a = k * math.pi / 2
        bl = []
        bl.append(box('spar', (0.09, 0.09, 2.6), COL_VILLAGE, MAT['wood'], loc=(0, -0.1, 0.1), base=True))
        bl.append(box('sail', (0.55, 0.03, 2.0), COL_VILLAGE, MAT['cloth'], loc=(0.33, -0.08, 0.55), base=True))
        for z in (0.6, 1.1, 1.6, 2.1, 2.5):
            bl.append(box('slat', (0.62, 0.05, 0.04), COL_VILLAGE, MAT['wood'], loc=(0.31, -0.12, z)))
        blade = join(bl, f'blade{k}')
        blade.rotation_euler = (0, a, 0)
        blade_parts.append(blade)
    blades = join(blade_parts, 'Windmill Blades')
    blades.parent = hub
    hub.rotation_euler = (0, 0, 0)
    hub.keyframe_insert('rotation_euler', index=1, frame=1)
    hub.rotation_euler = (0, math.tau, 0)
    hub.keyframe_insert('rotation_euler', index=1, frame=FRAMES + 1)
    return root


def well(x, y):
    HOUSE_SPOTS.append((Vector((x, y)), 1.2))
    z = height(x, y)
    parts = [
        cone('well ring', 0.55, 0.55, 0.6, COL_VILLAGE, MAT['stone'], seg=16, loc=(0, 0, -0.1)),
        cone('well water', 0.45, 0.45, 0.45, COL_VILLAGE, MAT['water'], seg=16, loc=(0, 0, -0.1)),
    ]
    for sx in (-1, 1):
        parts.append(box('well post', (0.08, 0.08, 1.4), COL_VILLAGE, MAT['wood'], loc=(sx * 0.5, 0, 0.3), base=True))
    parts.append(box('well axle', (1.1, 0.06, 0.06), COL_VILLAGE, MAT['wood'], loc=(0, 0, 1.2)))
    r = roof_prism('well roof', 1.0, 0.7, 0.45, 0.15, COL_VILLAGE, MAT['roof_red'])
    r.location = (0, 0, 1.65)
    r.rotation_euler = (0, 0, math.pi / 2)
    parts.append(r)
    parts.append(cone('bucket', 0.12, 0.14, 0.2, COL_VILLAGE, MAT['wood_light'], seg=10, loc=(0, 0, 0.65)))
    ob = join(parts, 'Well')
    ob.location = (x, y, z)
    return ob


def lantern(x, y, i):
    z = height(x, y)
    post = join([
        cone('lp', 0.05, 0.04, 1.6, COL_VILLAGE, MAT['wood'], seg=6),
        box('la', (0.4, 0.05, 0.05), COL_VILLAGE, MAT['wood'], loc=(0.18, 0, 1.55)),
        box('lh', (0.16, 0.16, 0.2), COL_VILLAGE, MAT['metal'], loc=(0.33, 0, 1.38)),
    ], f'Lantern {i}')
    post.location = (x, y, z)
    glow = box(f'Lantern Glow {i}', (0.12, 0.12, 0.14), COL_VILLAGE, MAT['lamp'], loc=(x + 0.33, y, z + 1.36))
    ld = bpy.data.lights.new(f'Lantern Light {i}', 'POINT')
    ld.energy = 25
    ld.color = (1.0, 0.62, 0.3)
    ld.shadow_soft_size = 0.08
    lo = bpy.data.objects.new(f'Lantern Light {i}', ld)
    lo.location = (x + 0.33, y, z + 1.25)
    link(lo, COL_VILLAGE)
    return post


def ribbon(name, pts, width, col, mat, zoff=0.03, follow=True, uv=True):
    """中心線に沿った帯状メッシュ(道・小川)。follow=True なら地形の高さに沿わせる。"""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    rows = []
    acc = 0.0
    for i, p in enumerate(pts):
        a = pts[max(i - 1, 0)]
        b = pts[min(i + 1, len(pts) - 1)]
        t = Vector((b[0] - a[0], b[1] - a[1], 0)).normalized()
        n = Vector((-t.y, t.x, 0))
        w = width(i / (len(pts) - 1)) if callable(width) else width
        row = []
        for s in (-1, 1):
            q = Vector((p[0], p[1], 0)) + n * s * w / 2
            z = height(q.x, q.y) + zoff if follow else p[2]
            row.append(bm.verts.new((q.x, q.y, z)))
        if i > 0:
            acc += (Vector(p[:2]) - Vector(pts[i - 1][:2])).length
        rows.append((row, acc))
    for i in range(len(rows) - 1):
        (r0, a0), (r1, a1) = rows[i], rows[i + 1]
        f = bm.faces.new((r0[0], r0[1], r1[1], r1[0]))
        for lp, uvv in zip(f.loops, ((0, a0), (1, a0), (1, a1), (0, a1))):
            lp[uvl].uv = (uvv[0], uvv[1] * 0.25)
    return obj_from_bm(name, bm, col, mat, smooth=True)


def catmull(points, n=8):
    out = []
    P = [Vector(points[0])] + [Vector(p) for p in points] + [Vector(points[-1])]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(Vector(points[-1]))
    return [tuple(v) for v in out]


# ---------------------------------------------------------------------------
# 配置
# ---------------------------------------------------------------------------
# 池の水位:池のふちの最低点より少し下
_pond_rim = min(base_height(POND.x + math.cos(a) * (POND_R + 0.3), POND.y + math.sin(a) * (POND_R + 0.3))
                - 0.9 * smoothstep(POND_R + 0.5, 0, POND_R + 0.3)
                for a in [i * math.tau / 32 for i in range(32)])
WATER_LEVEL = _pond_rim - 0.08

PATH = catmull([(-7.6, -4.4), (-5.4, -3.0), (-1.8, -0.6), (-0.4, 0.2), (-1.4, 1.6), (-1.6, 3.0), (-3.0, 3.6),
                (WINDMILL.x + 0.8, WINDMILL.y - 1.2)], n=10)
PATH2 = catmull([(-0.4, 0.2), (1.2, -1.2), (2.2, -1.5), (POND.x - 1.3, POND.y + 1.1)], n=10)
PATH3 = catmull([(-0.4, 0.2), (1.2, 1.2), (2.6, 2.0), (FIELD_C.x - 0.5, FIELD_C.y - 1.9)], n=8)
PATH4 = catmull([(-4.1, -2.2), (-3.9, -2.9), (COURT_C.x + 0.4, COURT_C.y + 1.5)], n=8)
ALL_PATHS = [PATH, PATH2, PATH3, PATH4]


def path_dist(x, y):
    p = Vector((x, y))
    best = 99
    for path in ALL_PATHS:
        for a, b in zip(path, path[1:]):
            best = min(best, dist_to_segment(p, Vector(a[:2]), Vector(b[:2])))
    return best


def in_rect(x, y, c, size, rot, pad=0.0):
    dx, dy = x - c.x, y - c.y
    cs, sn = math.cos(-rot), math.sin(-rot)
    lx, ly = dx * cs - dy * sn, dx * sn + dy * cs
    return abs(lx) <= size[0] / 2 + pad and abs(ly) <= size[1] / 2 + pad


# 村(家)
house('House A', -3.1, 1.9, face_plaza(-3.1, 1.9, 0.15), 1.8, 2.4, 1.4, 'plaster', 'roof_red')
house('House B', 2.6, -0.3, face_plaza(2.6, -0.3, -0.1), 1.6, 2.0, 1.3, 'plaster2', 'roof_blue', chimney=False)
house('House C', -1.7, -2.9, face_plaza(-1.7, -2.9, 0.1), 1.7, 2.6, 1.3, 'plaster', 'roof_orange', floors=2)
house('House D', 0.7, -3.7, face_plaza(0.7, -3.7, -0.2), 1.5, 1.9, 1.3, 'plaster3', 'roof_red')
house('House E', 0.4, 3.7, face_plaza(0.4, 3.7), 2.0, 2.8, 1.5, 'plaster', 'roof_green', floors=2)
house('House F', -5.6, 0.6, face_plaza(-5.6, 0.6, 0.3), 1.4, 1.8, 1.2, 'plaster2', 'roof_orange', chimney=False)
house('Barn', 5.6, 1.0, math.radians(100), 2.4, 3.2, 1.6, 'plaster3', 'roof_red')
well(PLAZA.x - 0.2, PLAZA.y - 0.3)
windmill(WINDMILL.x, WINDMILL.y)


def scatter_mask(px, py, rr):
    base = smoothstep(0.93, 0.78, rr)
    if base <= 0:
        return 0, 0, 0
    pd = path_dist(px, py)
    p = Vector((px, py))
    clear = 1.0
    for c, r in HOUSE_SPOTS:
        clear = min(clear, smoothstep(r - 0.2, r + 0.6, (p - c).length))
    pond = smoothstep(POND_R + 0.2, POND_R + 0.7, (p - POND).length)
    stream = smoothstep(0.4, 0.9, dist_to_segment(p, POND, POND + STREAM_DIR * 12))
    field = 0.0 if in_rect(px, py, FIELD_C, FIELD_SIZE, FIELD_ROT, 0.5) else 1.0
    court = 0.0 if in_rect(px, py, COURT_C, (3.4, 2.6), COURT_ROT, 0.6) else 1.0
    plaza = smoothstep(1.6, 2.6, (p - PLAZA).length)
    trees = base * clear * pond * stream * field * court * plaza * smoothstep(0.8, 1.6, pd)
    # 木は村から離れた場所ほど多い
    trees *= 0.25 + 0.75 * smoothstep(3.0, 6.0, (p - PLAZA).length)
    flowers = base * pond * stream * field * court * smoothstep(0.4, 0.8, pd) * min(1.0, clear + 0.4)
    rocks = base * pond * field * court * smoothstep(0.6, 1.2, pd) * clear * 0.5 + 0.5 * smoothstep(0.75, 0.92, rr) * base
    return trees, flowers, rocks


island = make_island('Island', R, DEPTH, sub=6, hfunc=height, scatter_fn=scatter_mask)
add_scatter(island, [
    dict(attr='trees', col=COL_TREES, dist=0.9, density=0.55, scale=(0.75, 1.35), seed=3),
    dict(attr='rocks', col=COL_ROCKS, dist=0.6, density=0.25, scale=(0.4, 1.4), tilt=0.4, seed=5),
    dict(attr='flowers', col=COL_FLOWERS, dist=0.12, density=6.0, scale=(0.7, 1.4), tilt=0.25, seed=7),
], 'Scatter Island')

# 小さな浮島たち(同じ関数を縮小して再利用)
SMALL_ISLANDS = []
for i, (cx, cy, cz, r) in enumerate(((-13.5, 6.0, 2.5, 2.2), (12.5, 7.5, -2.0, 1.6), (-9.0, -12.0, -3.5, 1.4),
                                       (14.5, -6.0, 3.8, 1.1))):
    s = make_island(f'Islet {i}', r, r * 1.6, center=(cx, cy, cz), sub=4, seed=10 + i * 3)
    add_scatter(s, [
        dict(attr='trees', col=COL_TREES, dist=0.9, density=0.45, scale=(0.6, 1.1), seed=40 + i),
        dict(attr='flowers', col=COL_FLOWERS, dist=0.15, density=4.0, scale=(0.7, 1.3), tilt=0.25, seed=50 + i),
    ], f'Scatter Islet {i}')
    SMALL_ISLANDS.append(s)

# 道
paths = [ribbon(f'Path {i}', p, 0.75 if i == 0 else 0.6, COL_VILLAGE, MAT['soil'], zoff=0.025)
         for i, p in enumerate(ALL_PATHS)]
plaza_bm = bmesh.new()
bmesh.ops.create_circle(plaza_bm, cap_ends=True, radius=1.6, segments=32)
for v in plaza_bm.verts:
    v.co.z = height(PLAZA.x + v.co.x, PLAZA.y + v.co.y) + 0.035
obj_from_bm('Plaza', plaza_bm, COL_VILLAGE, MAT['stone'], smooth=True, loc=(PLAZA.x, PLAZA.y, 0))

# 街灯
for i, k in enumerate((8, 22, 34, 48, 60)):
    if k < len(PATH):
        x, y = PATH[k][:2]
        a = PATH[min(k + 1, len(PATH) - 1)]
        t = Vector((a[0] - x, a[1] - y)).normalized()
        lantern(x - t.y * 0.65, y + t.x * 0.65, i)
lantern(POND.x - 1.9, POND.y + 1.4, 9)

# 池・小川・滝
pond_bm = bmesh.new()
bmesh.ops.create_circle(pond_bm, cap_ends=True, radius=POND_R + 0.7, segments=48)
pond = obj_from_bm('Pond', pond_bm, COL_NATURE, MAT['water'], loc=(POND.x, POND.y, WATER_LEVEL))
# 小川:池から島のふちまで
th = math.atan2(STREAM_DIR.y, STREAM_DIR.x)
rim_r = edge_scale(th) * R
stream_pts = [(POND.x + STREAM_DIR.x * t, POND.y + STREAM_DIR.y * t, WATER_LEVEL)
              for t in [POND_R * 0.6 + k * 0.25 for k in range(int((rim_r - POND.length - POND_R * 0.6) / 0.25) + 2)]]
stream = ribbon('Stream', stream_pts, 0.75, COL_NATURE, MAT['water'], follow=False)
# 滝:ふちから放物線を描いて落ちる帯
end = Vector(stream_pts[-1])
fall_pts = []
for k in range(40):
    t = k / 39
    out_d = 0.25 + 1.6 * t ** 0.6
    fall_pts.append((end.x + STREAM_DIR.x * out_d, end.y + STREAM_DIR.y * out_d, end.z - 0.02 - 15.0 * t ** 1.6))
fbm = bmesh.new()
uvl = fbm.loops.layers.uv.new('UVMap')
n = Vector((-STREAM_DIR.y, STREAM_DIR.x, 0))
rows = []
for k, p in enumerate(fall_pts):
    w = 0.38 + 0.5 * (k / 39)
    rows.append([fbm.verts.new(Vector(p) + n * s * w) for s in (-1, 1)])
for k in range(len(rows) - 1):
    f = fbm.faces.new((rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]))
    for lp, uvv in zip(f.loops, ((0, k / 39), (1, k / 39), (1, (k + 1) / 39), (0, (k + 1) / 39))):
        lp[uvl].uv = uvv
waterfall = obj_from_bm('Waterfall', fbm, COL_NATURE, MAT['waterfall'], smooth=True)
waterfall.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.02

# 畑(麦)+ 柵
cs, sn = math.cos(FIELD_ROT), math.sin(FIELD_ROT)
soil_bm = bmesh.new()
nx, ny = 24, 18
grid = []
for ix in range(nx + 1):
    row = []
    for iy in range(ny + 1):
        lx = (ix / nx - 0.5) * FIELD_SIZE[0]
        ly = (iy / ny - 0.5) * FIELD_SIZE[1]
        x = FIELD_C.x + lx * cs - ly * sn
        y = FIELD_C.y + lx * sn + ly * cs
        row.append(soil_bm.verts.new((x, y, height(x, y) + 0.03)))
    grid.append(row)
for ix in range(nx):
    for iy in range(ny):
        soil_bm.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))
obj_from_bm('Field Soil', soil_bm, COL_NATURE, MAT['soil'], smooth=True)

wheat_bm = bmesh.new()
rnd = random.Random(9)
rows_n = 14
for r in range(rows_n):
    ly = (r + 0.5) / rows_n - 0.5
    for k in range(60):
        lx = (k + 0.5) / 60 - 0.5
        if rnd.random() < 0.08:
            continue
        lxx = lx * (FIELD_SIZE[0] - 0.3) + rnd.uniform(-0.02, 0.02)
        lyy = ly * (FIELD_SIZE[1] - 0.3) + rnd.uniform(-0.03, 0.03)
        x = FIELD_C.x + lxx * cs - lyy * sn
        y = FIELD_C.y + lxx * sn + lyy * cs
        wheat_bm.verts.new((x, y, height(x, y) + 0.03))
wheat = obj_from_bm('Wheat Field', wheat_bm, COL_NATURE)
add_scatter(wheat, [dict(points_input=True, col=COL_WHEAT, scale=(0.8, 1.25), tilt=0.12)], 'Scatter Wheat')

fence_parts = []
fw, fd = FIELD_SIZE[0] / 2 + 0.35, FIELD_SIZE[1] / 2 + 0.35
corners = [(-fw, -fd), (fw, -fd), (fw, fd), (-fw, fd), (-fw, -fd)]
for (ax, ay), (bx, by) in zip(corners, corners[1:]):
    L_ = math.hypot(bx - ax, by - ay)
    n_posts = int(L_ / 0.8) + 1
    for k in range(n_posts):
        t = k / n_posts
        lx, ly = lerp(ax, bx, t), lerp(ay, by, t)
        if abs(ly + fd) < 0.01 and abs(lx) < 0.6:
            continue  # 入口
        x = FIELD_C.x + lx * cs - ly * sn
        y = FIELD_C.y + lx * sn + ly * cs
        fence_parts.append(box('fp', (0.07, 0.07, 0.6), COL_NATURE, MAT['wood_light'], loc=(x, y, height(x, y) - 0.05), base=True))
    ang = math.atan2(by - ay, bx - ax) + FIELD_ROT
    for z in (0.25, 0.45):
        segs = 6
        for k in range(segs):
            t0, t1 = k / segs, (k + 1) / segs
            lx, ly = lerp(ax, bx, (t0 + t1) / 2), lerp(ay, by, (t0 + t1) / 2)
            if abs(ly + fd) < 0.01 and abs(lx) < 0.6:
                continue
            x = FIELD_C.x + lx * cs - ly * sn
            y = FIELD_C.y + lx * sn + ly * cs
            fence_parts.append(box('fr', (L_ / segs + 0.02, 0.04, 0.05), COL_NATURE, MAT['wood_light'],
                                   loc=(x, y, height(x, y) + z), rot=(0, 0, ang)))
join(fence_parts, 'Field Fence')

# スケアクロウ(かかし)
sx, sy = FIELD_C.x + 0.3, FIELD_C.y + 0.2
sz = height(sx, sy)
join([
    box('scp', (0.06, 0.06, 1.5), COL_NATURE, MAT['wood'], loc=(sx, sy, sz), base=True),
    box('sca', (0.9, 0.06, 0.06), COL_NATURE, MAT['wood'], loc=(sx, sy, sz + 1.15)),
    box('scb', (0.38, 0.22, 0.5), COL_NATURE, MAT['roof_blue'], loc=(sx, sy, sz + 0.8), base=True),
    ico('sch', 0.16, COL_NATURE, MAT['cloth'], loc=(sx, sy, sz + 1.45)),
    cone('sct', 0.3, 0.0, 0.25, COL_NATURE, MAT['wheat'], loc=(sx, sy, sz + 1.53), seg=12),
], 'Scarecrow')

# 砂のバレーコート(ネット・ボール)
cz = base_height(COURT_C.x, COURT_C.y)
court_parts = [box('sand', (3.4, 2.6, 0.25), COL_VILLAGE, MAT['sand'], loc=(0, 0, -0.17), base=True)]
for lx in (-1.5, 1.5):
    court_parts.append(box('line', (0.04, 2.2, 0.01), COL_VILLAGE, MAT['white'], loc=(lx, 0, 0.085)))
for ly in (-1.1, 1.1):
    court_parts.append(box('line', (3.04, 0.04, 0.01), COL_VILLAGE, MAT['white'], loc=(0, ly, 0.085)))
for ly in (-1.25, 1.25):
    court_parts.append(cone('netpost', 0.035, 0.035, 1.25, COL_VILLAGE, MAT['metal'], seg=8, loc=(0, ly, 0.05)))
court = join(court_parts, 'Beach Court')
court.location = (COURT_C.x, COURT_C.y, cz)
court.rotation_euler = (0, 0, COURT_ROT)
net_bm = bmesh.new()
bmesh.ops.create_grid(net_bm, x_segments=24, y_segments=5, size=1.0)
for v in net_bm.verts:
    v.co = Vector((0, v.co.x * 1.22, 0.95 + v.co.y * 0.22))
net = obj_from_bm('Net', net_bm, COL_VILLAGE, MAT['net'])
wire = net.modifiers.new('Wireframe', 'WIREFRAME')
wire.thickness = 0.008
net.parent = court
ball = ico('Volleyball', 0.11, COL_VILLAGE, MAT['ball'], sub=3, smooth=True)
ball.parent = court
# ボールがネットを越えて行き来する(放物線のキーフレーム)
for f in range(1, FRAMES + 2, 4):
    ph = ((f - 1) / FRAMES * 4) % 2      # 1 ループで 2 往復
    side = 1 if ph < 1 else -1
    t = ph % 1
    xx = side * lerp(-1.1, 1.1, t)
    zz = 0.25 + 2.0 * 4 * t * (1 - t)
    ball.location = (xx, 0.2 * math.sin(f * 0.1), zz)
    ball.keyframe_insert('location', frame=f)
    ball.rotation_euler = (f * 0.25, f * 0.1, 0)
    ball.keyframe_insert('rotation_euler', frame=f)

# 島の下に垂れる小さな岩
for i in range(10):
    a = random.uniform(0, math.tau)
    r = random.uniform(2.0, 6.5)
    zz = -random.uniform(3, 7)
    ico(f'Hanging Rock {i}', random.uniform(0.3, 0.7), COL_WORLD, MAT['rock'], sub=2, jitter=0.3,
        scale=(1, 1, 1.8), seed=600 + i, loc=(math.cos(a) * r * 1.35, math.sin(a) * r * 1.35, zz - 3))

# 浮遊する光の結晶(島のまわりをゆっくり回る)
crystal_mat = simple('Crystal', (0.4, 0.8, 1.0), rough=0.05, emit=(0.3, 0.7, 1.0), emit_strength=8, transmission=0.6)
orbit = bpy.data.objects.new('Crystal Orbit', None)
link(orbit, COL_NATURE)
for i in range(6):
    a = i * math.tau / 6
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.22, radius2=0.0, depth=0.6,
                          matrix=Matrix.Translation((0, 0, 0.3)))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.22, radius2=0.0, depth=0.4,
                          matrix=Matrix.Translation((0, 0, -0.2)) @ Matrix.Rotation(math.pi, 4, 'X'))
    c = obj_from_bm(f'Crystal {i}', bm, COL_NATURE, crystal_mat,
                    loc=(math.cos(a) * 11.5, math.sin(a) * 11.5, -1.5 + 1.5 * math.sin(i * 1.7)))
    c.parent = orbit
    c.keyframe_insert('rotation_euler', index=2, frame=1)
    c.rotation_euler.z = math.tau * 2
    c.keyframe_insert('rotation_euler', index=2, frame=FRAMES + 1)
orbit.keyframe_insert('rotation_euler', index=2, frame=1)
orbit.rotation_euler.z = math.tau / 3   # 120°回るとまた同じ並びになる(6 個 → 60°周期)
orbit.keyframe_insert('rotation_euler', index=2, frame=FRAMES + 1)

# 鳥(シェイプキーで羽ばたき、空の親を回して周回)
flock = bpy.data.objects.new('Flock', None)
link(flock, COL_SKY)
flock.location = (0, 0, 7.5)
for i in range(7):
    bm = bmesh.new()
    pts = [(0, 0.25, 0), (0, -0.15, 0), (-0.55, -0.05, 0.08), (0.55, -0.05, 0.08), (0, 0.35, 0.02)]
    v = [bm.verts.new(p) for p in pts]
    bm.faces.new((v[0], v[2], v[1]))
    bm.faces.new((v[0], v[1], v[3]))
    bird = obj_from_bm(f'Bird {i}', bm, COL_SKY, MAT['bird'])
    bird.shape_key_add(name='Basis')
    up = bird.shape_key_add(name='WingsUp')
    up.data[2].co = Vector((-0.45, -0.05, 0.35))
    up.data[3].co = Vector((0.45, -0.05, 0.35))
    dn = bird.shape_key_add(name='WingsDown')
    dn.data[2].co = Vector((-0.48, -0.05, -0.25))
    dn.data[3].co = Vector((0.48, -0.05, -0.25))
    period = 8
    off = i * 3
    for f in range(1, FRAMES + 2, period // 2):
        k = ((f + off) // (period // 2)) % 2
        up.value, dn.value = (1.0, 0.0) if k == 0 else (0.0, 1.0)
        up.keyframe_insert('value', frame=f)
        dn.keyframe_insert('value', frame=f)
    a = i * 0.35
    rad = 10 + (i % 3) * 1.2
    bird.location = (math.cos(a) * rad, math.sin(a) * rad, (i % 4) * 0.5 - 1)
    bird.rotation_euler = (0, 0, a)   # 進行方向(反時計回り)を向く
    bird.scale = (0.8, 0.8, 0.8)
    bird.parent = flock
flock.keyframe_insert('rotation_euler', index=2, frame=1)
flock.rotation_euler.z = math.tau
flock.keyframe_insert('rotation_euler', index=2, frame=FRAMES + 1)

# 雲(ボリューム)
cloud_spots = [(-6, 9, -6, 4.0), (15, -1, -10, 4.5), (-11, -3, -9, 4.0), (5, 11, -10, 3.5), (12, 2, -5, 3.0),
               (-3, -12, -11, 4.0), (-14, 12, 1, 3.0), (16, -13, 0, 3.0)]
for i, (x, y, z, s) in enumerate(cloud_spots):
    c = ico(f'Cloud {i}', 1.0, COL_SKY, MAT['cloud'], sub=2, loc=(x, y, z))
    c.scale = (s * 1.6, s * 1.1, s * 0.7)
    c.rotation_euler = (0, 0, random.uniform(0, math.pi))
    c.visible_shadow = False

# 雲海(はるか下の、もこもこした面)
sea_bm = bmesh.new()
bmesh.ops.create_grid(sea_bm, x_segments=160, y_segments=160, size=110)
sea = obj_from_bm('Cloud Sea', sea_bm, COL_SKY, MAT['cloud_sea'], smooth=True, loc=(0, 0, -24))
tex = bpy.data.textures.new('CloudSeaTex', 'CLOUDS')
tex.noise_scale = 6.0
tex.noise_depth = 3
disp = sea.modifiers.new('Displace', 'DISPLACE')
disp.texture = tex
disp.strength = 5.0
disp.texture_coords = 'GLOBAL'

# ---------------------------------------------------------------------------
# 空・太陽
# ---------------------------------------------------------------------------
SUN_AZ = math.radians(-120)   # 太陽の方角(+X から反時計回り)
SUN_EL = math.radians(13)
sun_dir = Vector((math.cos(SUN_EL) * math.cos(SUN_AZ), math.cos(SUN_EL) * math.sin(SUN_AZ), math.sin(SUN_EL)))

world = bpy.data.worlds.new('Sky')
scene.world = world
wt = world.node_tree if world.node_tree else None
if wt is None:
    world.use_nodes = True
    wt = world.node_tree
for n in list(wt.nodes):
    wt.nodes.remove(n)
wout = wt.nodes.new('ShaderNodeOutputWorld')
sky = wt.nodes.new('ShaderNodeTexSky')
for st in ('MULTIPLE_SCATTERING', 'SINGLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE'):
    try:
        sky.sky_type = st
        break
    except Exception:
        continue
for prop, val in (('sun_elevation', SUN_EL), ('sun_rotation', SUN_AZ - math.pi / 2), ('sun_disc', False),
                  ('altitude', 1500.0), ('air_density', 1.0), ('aerosol_density', 1.0), ('dust_density', 1.0),
                  ('ozone_density', 1.0), ('sun_direction', sun_dir)):
    try:
        setattr(sky, prop, val)
    except Exception:
        pass
bg = wt.nodes.new('ShaderNodeBackground')
bg.inputs['Strength'].default_value = 0.22
wt.links.new(sky.outputs[0], bg.inputs['Color'])
wt.links.new(bg.outputs[0], wout.inputs['Surface'])

sun_data = bpy.data.lights.new('Sun', 'SUN')
sun_data.energy = 5.5
sun_data.color = (1.0, 0.72, 0.48)
sun_data.angle = math.radians(1.5)
sun = bpy.data.objects.new('Sun', sun_data)
sun.rotation_euler = (-sun_dir).to_track_quat('-Z', 'Y').to_euler()
link(sun, COL_RIG)

# 夕方の空からの青い補助光(影を青く)
fill_data = bpy.data.lights.new('Sky Fill', 'SUN')
fill_data.energy = 0.35
fill_data.color = (0.55, 0.7, 1.0)
fill_data.angle = math.radians(30)
fill = bpy.data.objects.new('Sky Fill', fill_data)
fill.rotation_euler = (math.radians(30), 0, math.radians(60))
link(fill, COL_RIG)

# ---------------------------------------------------------------------------
# カメラ
# ---------------------------------------------------------------------------
def camera(name, loc, target, lens=50, fstop=None, focus=None):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.clip_end = 500
    co = bpy.data.objects.new(name, cd)
    co.location = loc
    link(co, COL_RIG)
    look_at(co, target)
    if fstop:
        cd.dof.use_dof = True
        cd.dof.aperture_fstop = fstop
        cd.dof.focus_distance = focus or (Vector(target) - Vector(loc)).length
    return co


CAMS = {
    'hero': camera('Cam Hero', (25.0, -27.0, 14.5), (0.0, 0.5, -2.2), lens=45, fstop=8),
    'village': camera('Cam Village', (7.2, -8.5, 3.6), (-0.6, 0.8, 0.6), lens=32, fstop=2.8),
    'below': camera('Cam Below', (13.0, -18.0, -10.0), (1.5, -1.0, -3.5), lens=24),
}
# ターンテーブル
target = bpy.data.objects.new('Turntable Target', None)
target.location = (0, 0, -1.8)
link(target, COL_RIG)
rig = bpy.data.objects.new('Turntable Rig', None)
link(rig, COL_RIG)
tcam = camera('Cam Turntable', (0, -34.0, 9.0), (0, 0, -1.8), lens=40)
tcam.parent = rig
tc = tcam.constraints.new('TRACK_TO')
tc.target = target
tc.track_axis = 'TRACK_NEGATIVE_Z'
tc.up_axis = 'UP_Y'
rig.rotation_euler.z = 0
rig.keyframe_insert('rotation_euler', index=2, frame=1)
rig.rotation_euler.z = math.tau
rig.keyframe_insert('rotation_euler', index=2, frame=FRAMES + 1)
scene.camera = CAMS['hero']

# ---------------------------------------------------------------------------
# レンダー設定・コンポジット
# ---------------------------------------------------------------------------
r = scene.render
r.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = SAMPLES
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.02
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 3
scene.cycles.glossy_bounces = 3
scene.cycles.transmission_bounces = 6
scene.cycles.volume_bounces = 0
scene.cycles.transparent_max_bounces = 8
scene.cycles.caustics_reflective = False
scene.cycles.caustics_refractive = False
scene.cycles.blur_glossy = 1.0
try:
    scene.cycles.volume_step_rate = 3.0
    scene.cycles.volume_max_steps = 256
except Exception:
    pass
r.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = 0.1
r.image_settings.file_format = 'PNG'
r.use_persistent_data = True


def setup_compositor():
    ng = bpy.data.node_groups.new('Post', 'CompositorNodeTree')
    ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    N, L = ng.nodes, ng.links.new
    rl = N.new('CompositorNodeRLayers')
    glare = N.new('CompositorNodeGlare')
    for key, val in (('Type', 'Bloom'), ('Quality', 'High'), ('Threshold', 1.0), ('Strength', 0.35), ('Size', 0.6)):
        try:
            glare.inputs[key].default_value = val
        except Exception:
            pass
    lens = N.new('CompositorNodeLensdist')
    for key, val in (('Dispersion', 0.012), ('Distortion', 0.0)):
        try:
            lens.inputs[key].default_value = val
        except Exception:
            pass
    hs = N.new('CompositorNodeHueSat')
    for key, val in (('Saturation', 1.18), ('Value', 1.0)):
        try:
            hs.inputs[key].default_value = val
        except Exception:
            pass
    out = N.new('NodeGroupOutput')
    L(rl.outputs['Image'], glare.inputs['Image'])
    L(glare.outputs['Image'], hs.inputs['Image'])
    L(hs.outputs['Image'], lens.inputs['Image'])
    L(lens.outputs['Image'], out.inputs[0])
    scene.compositing_node_group = ng
    r.use_compositing = True


try:
    setup_compositor()
except Exception as e:  # 古い/新しい API の違いで失敗してもレンダリングは続ける
    print('compositor skipped:', e)

print(f'objects: {len(bpy.data.objects)}  meshes: {len(bpy.data.meshes)}  materials: {len(bpy.data.materials)}')


# ---------------------------------------------------------------------------
# 出力
# ---------------------------------------------------------------------------
def render_still(cam_key, w, h, frame=1):
    scene.camera = CAMS[cam_key]
    r.resolution_x, r.resolution_y = w, h
    r.resolution_percentage = 100
    scene.frame_set(frame)
    r.filepath = os.path.join(OUT, f'{cam_key}.png')
    bpy.ops.render.render(write_still=True)
    print('wrote', r.filepath)


if DO_BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'floating_village.blend'), compress=True)
    print('saved blend')

if DO_EXPORT:
    # 体積(雲)・雲海・ライトなど Web で重いものは外して GLB に
    skip = {o.name for o in COL_SKY.all_objects} | {o.name for o in COL_RIG.all_objects} | {'Waterfall'}
    for o in bpy.data.objects:
        try:
            o.select_set(o.type in {'MESH', 'EMPTY'} and o.name not in skip and o.visible_get())
        except Exception:
            pass
    for o in COL_SKY.all_objects:
        if o.name.startswith('Bird') or o.name == 'Flock':
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'floating_village.glb'), export_format='GLB',
                              use_selection=True, export_apply=True, export_animations=True,
                              export_yup=True)
    print('exported glb')

if DO_STILLS:
    W, H = (640, 360) if QUICK else (1920, 1080)
    for k in ('hero', 'village', 'below'):
        render_still(k, W, H, frame=1)

if DO_ANIM:
    scene.camera = tcam
    r.resolution_x, r.resolution_y = (480, 270) if QUICK else (768, 432)
    scene.cycles.samples = max(8, SAMPLES // 8)
    frames_dir = os.path.join(OUT, 'turntable')
    os.makedirs(frames_dir, exist_ok=True)
    r.filepath = os.path.join(frames_dir, 'f_')
    bpy.ops.render.render(animation=True)
    try:
        mp4 = os.path.join(OUT, 'turntable.mp4')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '24', '-i',
                        os.path.join(frames_dir, 'f_%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
                        '-crf', '20', mp4], check=True)
        gif = os.path.join(OUT, 'turntable.gif')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', mp4, '-vf',
                        'fps=12,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse',
                        gif], check=True)
        print('wrote', mp4, gif)
    except Exception as e:
        print('ffmpeg skipped:', e)
