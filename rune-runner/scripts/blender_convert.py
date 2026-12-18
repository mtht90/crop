# Blender (4.5) で素材を GLB に変換する。
#   blender -b -P blender_convert.py -- <mode> <in> <out> [options]
# mode:
#   char  <in.glb|fbx> <out.glb> <decimate比率>    キャラ: ポリゴンを減らし、テクスチャを1024pxに
#   anim  <in.glb> <out.glb> <clip,clip,...>      アニメ: 骨だけ残し、指定クリップだけ書き出す
#   prop  <in.fbx|gltf> <out.glb> <decimate比率>   背景小物
#   merge <out.glb> <decimate比率> <file::残すメッシュの正規表現> ...
#         キャラ+衣装: 1つ目の骨に、2つ目以降のメッシュを付け替えて1体にする
import bpy, sys, os

import re

argv = sys.argv[sys.argv.index('--') + 1:]
mode = argv[0]
MAX_TEX = 1024
bpy.ops.wm.read_factory_settings(use_empty=True)

def load(path):
    before = set(bpy.data.objects)
    ext = os.path.splitext(path)[1].lower()
    if ext in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == '.fbx':
        bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o not in before]

if mode == 'merge':
    dst, opt = argv[1], argv[2]
    main_arm = None
    for k, spec in enumerate(argv[3:]):
        path, _, keep = spec.partition('::')
        objs = load(path)
        arm = next((o for o in objs if o.type == 'ARMATURE'), None)
        rx = re.compile(keep) if keep else None
        drop = [o for o in objs if o.type == 'MESH' and rx and not rx.search(o.name)]
        objs = [o for o in objs if o not in drop]
        for o in drop:
            bpy.data.objects.remove(o, do_unlink=True)
        if k == 0:
            main_arm = arm
            continue
        for o in [o for o in objs if o.type == 'MESH']:
            mw = o.matrix_world.copy()
            o.parent = main_arm
            o.matrix_world = mw
            for m in o.modifiers:
                if m.type == 'ARMATURE':
                    m.object = main_arm
        # 衣装側の骨と空のノードは消す
        for o in objs:
            if o.type != 'MESH':
                bpy.data.objects.remove(o, do_unlink=True)
    # 衣装に入っている素肌の部分(Elf_Female_Body など)には、種族の肌のマテリアルを付ける
    for o in bpy.data.objects:
        m = re.match(r'^((Elf|Orc|Human)_(Female|Male))_Body', o.name)
        if o.type == 'MESH' and m:
            skin = bpy.data.materials.get('MI_' + m.group(1))
            if skin:
                for slot in o.material_slots:
                    slot.material = skin
    src = None
else:
    src, dst = argv[1], argv[2]
    opt = argv[3] if len(argv) > 3 else ''
    load(src)

def shrink_images():
    for img in bpy.data.images:
        if img.size[0] > MAX_TEX or img.size[1] > MAX_TEX:
            w, h = img.size
            s = MAX_TEX / max(w, h)
            img.scale(max(1, int(w * s)), max(1, int(h * s)))

def decimate(ratio):
    if ratio >= 0.999:
        return
    for ob in bpy.data.objects:
        if ob.type != 'MESH':
            continue
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        if tris < 1500:
            continue
        if ob.data.shape_keys:
            ob.shape_key_clear()  # 表情などのシェイプキーは使わない
        m = ob.modifiers.new('dec', 'DECIMATE')
        m.ratio = ratio
        m.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = ob
        # アーマチュアより先に適用する
        while ob.modifiers[0].name != 'dec':
            bpy.ops.object.modifier_move_up(modifier='dec')
        bpy.ops.object.modifier_apply(modifier='dec')

def merge_materials():
    # 同じマテリアルが複数あれば1つにまとめる(.001 など)
    for ob in bpy.data.objects:
        for slot in ob.material_slots:
            if slot.material and '.' in slot.material.name:
                base = bpy.data.materials.get(slot.material.name.split('.')[0])
                if base:
                    slot.material = base

common = dict(filepath=dst, export_format='GLB', export_image_format='WEBP',
              export_image_quality=82, export_draco_mesh_compression_enable=False,
              export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
              export_tangents=False, export_materials='EXPORT')

if mode in ('char', 'merge'):
    decimate(float(opt or '1'))
    merge_materials()
    shrink_images()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    bpy.ops.export_scene.gltf(**common, export_animations=False, export_skins=True,
                              export_morph=False)
elif mode == 'anim':
    keep = set(opt.split(','))
    for ob in list(bpy.data.objects):
        if ob.type == 'MESH':
            bpy.data.objects.remove(ob, do_unlink=True)
    for a in list(bpy.data.actions):
        if a.name not in keep:
            bpy.data.actions.remove(a)
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    for a in bpy.data.actions:
        a.use_fake_user = True
        tr = arm.animation_data.nla_tracks.new() if arm.animation_data else None
    print('KEEP', [a.name for a in bpy.data.actions])
    bpy.ops.export_scene.gltf(**common, export_animations=True, export_animation_mode='ACTIONS',
                              export_skins=True, export_force_sampling=True,
                              export_optimize_animation_size=True, export_frame_step=1,
                              export_def_bones=False, export_anim_single_armature=True)
elif mode == 'prop':
    decimate(float(opt or '1'))
    shrink_images()
    merge_materials()
    bpy.ops.export_scene.gltf(**common, export_animations=False)
print('WROTE', dst, os.path.getsize(dst))
