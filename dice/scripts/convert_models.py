# 外部素材(FBX / blend / glb)を、ゲームで使う glb に変換する(Blender の bpy で動かす)
#   python convert_models.py <素材を展開したフォルダ> <出力フォルダ>
# 1つのモデル = 1つのメッシュにまとめ、底の中心を原点に、指定の大きさにそろえる
import bpy, sys, os, math, mathutils

SRC, OUT = sys.argv[1], sys.argv[2]
Z = 'dl/x_models_3/Models'
V = f'{Z}/Village_Pack/Village_Pack/FBX'
E = f'{Z}/Environoment_pack/Environoment_pack/FBX'
ET = f'{Z}/Environoment_pack/Environoment_pack/Textures'
R = f'{Z}/RPG_ITEMS_V.1/RPG_ITENS_V.1/FBX'
F = f'{Z}/Furniture_pack/Furniture_pack/fbx/FBX'
D = 'dl/x_diceshapes/glTF'

# 名前: (ファイル, 合わせる寸法の軸 'h'=高さ 'w'=幅の最大 'r'=回転させずにそのまま, 大きさ, 葉のテクスチャ)
M = {
  # 村(Zsky / CC BY 4.0)
  'bakery': (f'{V}/Bakery.fbx', 'h', 4.2, None),
  'wizardshop': (f'{V}/WizardShop.fbx', 'h', 4.6, None),
  'windmill': (f'{V}/Windmill.fbx', 'h', 8.0, None),
  'blacksmith': (f'{V}/BlackSmithShop.fbx', 'h', 3.8, None),
  'statue': (f'{V}/AngelStatue.fbx', 'h', 2.2, None),
  'fence1': (f'{V}/Fence_01.fbx', 'w', 2.0, None),
  'fence2': (f'{V}/Fence_02.fbx', 'w', 2.0, None),
  'cauldron': (f'{V}/Cauldron.fbx', 'h', 0.8, None),
  'anvil': (f'{V}/Anvil.fbx', 'h', 0.6, None),
  'cake': (f'{V}/Cake.fbx', 'h', 0.5, None),
  'pie': (f'{V}/Pie.fbx', 'w', 0.5, None),
  'terrain': (f'{V}/TerrainVertex.fbx', 'w', 120.0, None),
  # 自然(Zsky / CC BY 4.0)
  'tree1': (f'{E}/Tree_Green_01.fbx', 'h', 5.5, 'Branch_Green.png'),
  'tree2': (f'{E}/Tree_Green_02.fbx', 'h', 6.0, 'Branch_Green.png'),
  'tree3': (f'{E}/Tree_Green_03.fbx', 'h', 5.0, 'Branch_Green.png'),
  'sakura': (f'{E}/WizardTree.fbx', 'h', 6.5, 'Branch.png'),
  'rock1': (f'{E}/Rock_01.fbx', 'h', 0.9, None),
  'rock2': (f'{E}/Rock_02.fbx', 'h', 1.1, None),
  'rock3': (f'{E}/Rock_03.fbx', 'h', 0.7, None),
  'rock4': (f'{E}/Rock_04.fbx', 'h', 1.4, None),
  'rock5': (f'{E}/Rock_05.fbx', 'h', 0.8, None),
  'rock6': (f'{E}/Rock_06.fbx', 'h', 1.6, None),
  'trunk1': (f'{E}/Trunk_01.fbx', 'w', 2.4, None),
  'trunk2': (f'{E}/Trunk_02.fbx', 'w', 2.0, None),
  'grass': (f'{E}/Grass.fbx', 'h', 0.6, None),
  'plant': (f'{E}/Plant.fbx', 'h', 0.7, None),
  'daisy': (f'{E}/Daisy.fbx', 'h', 0.45, None),
  'rose': (f'{E}/Rose.fbx', 'h', 0.5, None),
  'bellflower': (f'{E}/Bell_flower.fbx', 'h', 0.5, None),
  'anthurium': (f'{E}/Anthurium.fbx', 'h', 0.5, None),
  # 道具(Zsky / CC BY 4.0)
  'coin_gold': (f'{R}/GoldCoin.fbx', 'w', 1.0, None),
  'coin_silver': (f'{R}/SilverCoin.fbx', 'w', 1.0, None),
  'coin_copper': (f'{R}/CooperCoin.fbx', 'w', 1.0, None),
  'chest': (f'{R}/TreasureBox_closed.fbx', 'w', 1.0, None),
  'chest_open': (f'{R}/TreasureBox_open.fbx', 'w', 1.0, None),
  'potion_red': (f'{R}/BigPotion_Health.fbx', 'h', 1.0, None),
  'potion_blue': (f'{R}/BigPotion_Mana.fbx', 'h', 1.0, None),
  'potion_green': (f'{R}/BigPotion_Stamina.fbx', 'h', 1.0, None),
  'potion_small': (f'{R}/MinorPotion_Health.fbx', 'h', 1.0, None),
  'potion_buff': (f'{R}/Buff_potion.fbx', 'h', 1.0, None),
  'poison': (f'{R}/Poison.fbx', 'h', 1.0, None),
  'antidote': (f'{R}/Antidote.fbx', 'h', 1.0, None),
  'jewel1': (f'{R}/Jewel_01.fbx', 'h', 1.0, None),
  'jewel2': (f'{R}/Jewel_02.fbx', 'h', 1.0, None),
  'jewel3': (f'{R}/Jewel_03.fbx', 'h', 1.0, None),
  'jewel4': (f'{R}/Jewel_04.fbx', 'h', 1.0, None),
  'jewel5': (f'{R}/Jewel_05.fbx', 'h', 1.0, None),
  'scroll': (f'{R}/Parchament_closed.fbx', 'w', 1.0, None),
  'scroll_open': (f'{R}/Parchament_open.fbx', 'w', 1.0, None),
  'book1': (f'{R}/Book_01.fbx', 'h', 1.0, None),
  'book2': (f'{R}/Book_02.fbx', 'h', 1.0, None),
  'book3': (f'{R}/Book_03.fbx', 'h', 1.0, None),
  'goldbar': (f'{R}/GoldBar.fbx', 'w', 1.0, None),
  'ring': (f'{R}/Ring_05.fbx', 'w', 1.0, None),
  'necklace': (f'{R}/Necklace_05.fbx', 'h', 1.0, None),
  'meat': (f'{R}/Thigh.fbx', 'w', 1.0, None),
  'bones': (f'{R}/PileBones.fbx', 'w', 1.0, None),
  # 家具(Zsky / CC BY 4.0)
  'barrel': (f'{F}/Barrel.fbx', 'h', 0.9, None),
  'crate': (f'{F}/WoodenCrate_01.fbx', 'h', 0.7, None),
  'crate2': (f'{F}/WoodenCrate_02.fbx', 'h', 0.7, None),
  'woodbox': (f'{F}/Wood_Box.fbx', 'h', 0.6, None),
  'table': (f'{F}/Table_01.fbx', 'h', 0.8, None),
  'candles': (f'{F}/Candles_01.fbx', 'h', 0.4, None),
  'jar': (f'{F}/Jar_01.fbx', 'h', 0.5, None),
  'teapot': (f'{F}/Teapot.fbx', 'h', 0.4, None),
  # サイコロ(victorzzt / CC BY 4.0): 大きさ 1 にそろえる(中心を原点のまま)
  'd4': (f'{D}/Dice04.glb', 'c', 1.0, None),
  'd6': (f'{D}/Dice06.glb', 'c', 1.0, None),
  'd8': (f'{D}/Dice08.glb', 'c', 1.0, None),
  'd12': (f'{D}/Dice12.glb', 'c', 1.0, None),
  'd20': (f'{D}/Dice20.glb', 'c', 1.0, None),
  # 宝箱(Skeleton64 / CC BY 4.0)
  'chest2': ('dl/TreasureChest_02.blend', 'w', 1.0, None),
  # スター(JeremyWoods / CC BY 3.0)
  'star': ('dl/Star_7.blend', 'h', 1.0, None),
}

only = set(sys.argv[3:])
os.makedirs(OUT, exist_ok=True)
for name, (path, mode, size, leaf) in M.items():
    if only and name not in only: continue
    f = os.path.join(SRC, path)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = os.path.splitext(f)[1].lower()
    if ext == '.fbx': bpy.ops.import_scene.fbx(filepath=f)
    elif ext == '.glb': bpy.ops.import_scene.gltf(filepath=f)
    elif ext == '.blend':
        with bpy.data.libraries.load(f) as (src, dst): dst.objects = src.objects
        for o in dst.objects:
            if o and o.type == 'MESH': bpy.context.scene.collection.objects.link(o)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not meshes: print('NO MESH', name); continue
    # 親子・変形を焼き込んで 1 つにまとめる
    for o in bpy.context.scene.objects: o.select_set(False)
    for o in meshes:
        o.select_set(True)
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.context.view_layer.objects.active = meshes[0]
    for o in [o for o in bpy.context.scene.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    # 寸法をそろえる
    vs = [v.co for v in ob.data.vertices]
    mn = mathutils.Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    mx = mathutils.Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    dim = mx - mn
    if mode == 'h': s = size / dim.z
    elif mode == 'c': s = size / max(dim)
    else: s = size / max(dim.x, dim.y)
    ctr = (mn + mx) / 2
    off = mathutils.Vector((ctr.x, ctr.y, ctr.z if mode == 'c' else mn.z))
    for v in ob.data.vertices: v.co = (v.co - off) * s
    # 葉のテクスチャ(FBX が参照を失っているので付け直す)
    if leaf:
        img = bpy.data.images.load(os.path.join(SRC, ET, leaf))
        # 透明な所の色を葉の平均色で埋める(遠くで縁が白くにじむのを防ぐ)
        import numpy as np
        px = np.array(img.pixels[:]).reshape(-1, 4)
        solid = px[:, 3] > 0.5
        avg = px[solid, :3].mean(axis=0)
        px[~solid, :3] = avg
        img.pixels[:] = px.ravel()
        img.update()
        for m in ob.data.materials:
            if not m: continue
            if 'leaf' in m.name.lower() or 'branch' in m.name.lower() or (name == 'tree3' and m.name == 'Material.001'):
                m.use_nodes = True
                nt = m.node_tree; bsdf = nt.nodes.get('Principled BSDF')
                tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
                nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
                nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
                m.blend_method = 'CLIP' if hasattr(m, 'blend_method') else None
    print('MATS', name, [m.name for m in ob.data.materials if m])
    ob.name = name
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', use_selection=False,
                              export_apply=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials='EXPORT', export_image_format='WEBP' if not name.startswith('d') else 'AUTO')
    print('OK', name, tuple(round(x * s, 2) for x in dim), len(ob.data.polygons))
