"""
KayKit Dungeon Pack 1.0 (Kay Lousberg, CC0) -> public/assets/dungeon/kit.bin: the pieces the expedition's halls are built from,
thinned out, one material number per vertex (coloured at runtime, each area has its own stone).
usage: python bake.py <Models/gltf folder> <out.bin>            (python with the bpy module)
layout: u32 length + JSON {mats: [[name, rgb]], pieces: {name: [first vertex, vertices, first index, indices]}}, i16 xyz (mm), i8 normal + u8 material, u16 indices
"""
import bpy, bmesh, sys, os, json, struct, math
import numpy as np
SRC, OUT = sys.argv[1:3]
# name: (triangles to keep, True = only the side that faces the room)
P = {'wallSingle': (420, 1), 'wallSingle_decorationA': (560, 1), 'wallSingle_decorationB': (560, 1), 'wallSingle_windowGate': (640, 1), 'wall_gateDoor': (900, 1), 'wallSingle_door': (700, 1), 'wall_gate': (700, 1),
     'wall_broken': (900, 0), 'pillar': (560, 0), 'pillar_broken': (480, 0), 'torchWall': (260, 0), 'torch': (240, 0), 'banner': (154, 0), 'barrel': (300, 0), 'crate': (260, 0), 'chest_rare': (140, 0), 'chestTop_rare': (260, 0),
     'bookcaseWideFilled': (620, 0), 'bookcaseFilled_broken': (520, 0), 'skull': (280, 0), 'bricks': (200, 0), 'potA': (180, 0), 'potB_decorated': (240, 0), 'coinsMedium': (360, 0), 'lootSackA': (240, 0),
     'floorDecoration_shatteredBricks': (240, 0), 'floorDecoration_wood': (120, 0), 'trapdoor': (300, 0), 'tileSpikes_shallow': (260, 0), 'tableMedium': (260, 0), 'weaponRack': (420, 0), 'spellBook': (200, 0), 'artifact': (240, 0)}
mats, pieces = [], {}; V, NM, I = [], [], []; nv = ni = 0
for name, (keep, front) in P.items():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, ('../Characters/gltf/extra heads/' if name == 'skull' else '') + name + '.gltf.glb'))
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); me = o.data
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    kill = [f for f in bm.faces if (f.normal.z < -0.7 and f.calc_center_median().z < 0.02) or (front and (f.normal.y > 0.35))]  # blender: -y is the side that faces the room, z is up
    bmesh.ops.delete(bm, geom=kill, context='FACES'); bmesh.ops.triangulate(bm, faces=bm.faces); n0 = len(bm.faces); bm.to_mesh(me); bm.free()
    if n0 > keep:
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = keep / n0; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(32)); me = o.data
    slot = []
    for s in o.material_slots:
        c = next((n for n in s.material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')).inputs['Base Color'].default_value; k = s.material.name.split('.')[0]
        if k not in [m[0] for m in mats]: mats.append([k, [round(x, 4) for x in c[:3]]])
        slot.append([m[0] for m in mats].index(k))
    me.calc_loop_triangles(); seen = {}; idx = []; vs = []; ns = []; cn = me.corner_normals
    for t in me.loop_triangles:
        for l in t.loops:
            p = me.vertices[me.loops[l].vertex_index].co; n = cn[l].vector
            key = (round(p.x * 1000), round(p.z * 1000), round(-p.y * 1000), round(n.x * 40), round(n.z * 40), round(-n.y * 40), slot[t.material_index])
            if key not in seen: seen[key] = len(vs); vs.append(key[:3]); ns.append((round(n.x * 127), round(n.z * 127), round(-n.y * 127), key[6]))
            idx.append(seen[key])
    pieces[name] = [nv, len(vs), ni, len(idx)]; V += vs; NM += ns; I += idx; nv += len(vs); ni += len(idx)
    print(name, n0, '->', len(idx) // 3, 'v', len(vs))
h = json.dumps({'mats': mats, 'pieces': pieces}, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
pos = np.array(V, '<i2').tobytes(); pos += b'\0' * (-len(pos) % 4)
nm = np.array([[a & 255, b & 255, c & 255, d] for a, b, c, d in NM], 'u1').tobytes()
os.makedirs(os.path.dirname(OUT), exist_ok=True); open(OUT, 'wb').write(struct.pack('<I', len(h)) + h + pos + nm + np.array(I, '<u2').tobytes()); print(os.path.getsize(OUT), mats)
