# GASTRO Sushi Food Pack FREE(CGTrader)の .blend から、ゲームで使うネタだけを1つの GLB に書き出す。
# 使い方: blender -b GASTRO_Sushi_Food_Pack_FREE_v2.0.blend --python scripts/convert_gastro.py -- public/models/neta.glb
# ・各ネタの回転と拡大縮小をメッシュに焼き込み、底面の中心を原点にそろえる
# ・テクスチャは 1024px の JPEG に縮めて GLB に埋め込む(元は 2048px)
# この素材は再配布できないため、書き出した neta.glb はリポジトリに入れない(.gitignore 済み)
import bpy, re, sys, mathutils

out = sys.argv[sys.argv.index('--') + 1]

# ゲームでの名前: blend 内の名前
NETA = {
    'maguro': 'Nigiri_Tuna_001',
    'toro': 'Nigiri_Tuna_Fat_001',
    'salmon': 'Nigiri_Salmon_002',
    'kappa': 'Sushi_Small_Nori_001',
    'oshinko': 'Sushi_Small_Nori_002',
    'salmonmaki': 'Sushi_Small_Nori_004',
    'salmonroll': 'Sushi_Small_Salmon_002',
    'hanaroll': 'Sushi_Small_Salmon_007',
    'kyuriroll': 'Sushi_Small_Cucumber_005',
    'maguroGunkan': 'Sushi_Small_Narrow_Tuna_001',
    'toroGunkan': 'Sushi_Small_Narrow_Tuna_Fat_001',
    'toroMori': 'Sushi_Small_Narrow_Tuna_Fat_002',
    'temaki': 'Sushi_Big_Temaki_005',
    'futomaki': 'Sushi_Long_Nori_004',
}

scene = bpy.data.scenes.new('Export')
for key, name in NETA.items():
    src = bpy.data.objects.get(name)
    if src is None:
        raise SystemExit('見つからない: ' + name)
    obj = src.copy()
    obj.data = src.data.copy()
    obj.name = key
    obj.data.name = key
    m = src.matrix_world.copy()
    m.translation = mathutils.Vector((0, 0, 0))
    obj.data.transform(m)
    obj.parent = None
    obj.matrix_world = mathutils.Matrix.Identity(4)
    vs = [v.co for v in obj.data.vertices]
    mn = mathutils.Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    mx = mathutils.Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    off = mathutils.Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
    for v in obj.data.vertices:
        v.co -= off
    scene.collection.objects.link(obj)
    print('neta', key, tuple(round(x, 3) for x in (mx - mn)))

for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, 1024)

bpy.context.window.scene = scene
bpy.ops.export_scene.gltf(
    filepath=out, export_format='GLB', use_active_scene=True,
    export_image_format='JPEG', export_jpeg_quality=88, export_yup=True,
)
