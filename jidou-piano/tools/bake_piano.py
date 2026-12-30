"""形に陰影(奥まったところの暗さ)を焼き込んで GLB にする。 python tools/bake_piano.py <build_piano.py の出力フォルダ> [サンプル数]"""
import json, math, sys
import bpy
import numpy as np
D = sys.argv[1]; SAMPLES = int(sys.argv[2]) if len(sys.argv) > 2 else 96
bpy.ops.wm.open_mainfile(filepath=D + '/piano.blend')
J = json.load(open(D + '/piano.json'))
O = bpy.data.objects; sc = bpy.context.scene
B = lambda x, y, z: (x, -z, y)
WI = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]; BL = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0]; SH = {1: -.17, 3: .17, 6: -.22, 8: 0, 10: .22}
def keyx(p):
    pc = p % 12; w = (p // 12 - 1) * 7 + WI[pc] - 5
    return (w + 1) * 2.35 - 61.1 + SH[pc] if BL[pc] else (w + .5) * 2.35 - 61.1
def inst(g, loc, rz=0):
    o = bpy.data.objects.new(g + 'i', O[g].data); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler[2] = rz
KEYS = list(J['keys'])
for g, ps in J['keys'].items():
    rep = ps[len(ps) // 2]
    for p in ps:
        if p == rep: O[g].location = B(keyx(p), 0, 0)
        else: inst(g, B(keyx(p), 0, 0))
for k in range(3):
    d = [q for q in J['damper'] if q[4] == k]
    for i, (x, y, z, a, _) in enumerate(d):
        if i == len(d) // 2: O[f'damper{k}'].location = B(x, y, z); O[f'damper{k}'].rotation_euler[2] = a
        else: inst(f'damper{k}', B(x, y, z), a)
for i, (x, y, z, a) in enumerate(J['hammer']):
    if i == 44: O['hammer'].location = B(x, y - 4.6, z)
    else: inst('hammer', B(x, y - 4.6, z))
bpy.ops.mesh.primitive_plane_add(size=900, location=(0, 0, -74)); fl = bpy.context.object; fl.name = fl.data.name = 'floor'
m = bpy.data.materials.new('floor'); m.use_nodes = True; fl.data.materials.append(m)
fl.data.uv_layers[0].name = 'AO'

def uv_boxes(o):
    """模様(木目など)用の座標。いちばん正面に近い向きから投影する"""
    me = o.data; u = me.uv_layers.new(name='UVMap') if 'UVMap' not in me.uv_layers else me.uv_layers['UVMap']
    n = np.zeros(len(me.polygons) * 3); me.polygons.foreach_get('normal', n); n = np.abs(n.reshape(-1, 3)).argmax(1)
    co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    vi = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', vi)
    ls = np.zeros(len(me.polygons), int); me.polygons.foreach_get('loop_total', ls); ax = np.repeat(n, ls)
    c = co[vi]; a = np.where(ax == 0, c[:, 1], c[:, 0]); b = np.where(ax == 2, c[:, 1], c[:, 2])
    u.data.foreach_set('uv', (np.stack([a, b], 1) / 100).ravel().astype(np.float32))

ATLAS = {'big': (['body', 'lid', 'stand', 'bench', 'plate', 'board', 'pedal0', 'pedal1', 'pedal2'], 2048), 'keys': (KEYS, 1024), 'floor': (['floor'], 512)}
VERT = ['wires', 'damper0', 'damper1', 'damper2', 'hammer', 'logo']
for o in [O[n] for n in ATLAS['big'][0] + KEYS]: uv_boxes(o)
imgs = {}
sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0
w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = 90
def sel(names):
    bpy.ops.object.select_all(action='DESELECT')
    for n in names: O[n].select_set(True)
    bpy.context.view_layer.objects.active = O[names[0]]
for a, (names, size) in ATLAS.items():
    for n in names:
        me = O[n].data
        if 'AO' not in me.uv_layers: me.uv_layers.new(name='AO')
        me.uv_layers.active = me.uv_layers['AO']
        me.uv_layers['AO'].active_render = True
    if a != 'floor':
        sel(names); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0012 if a == 'big' else .004, area_weight=0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode='OBJECT')
    im = imgs[a] = bpy.data.images.new(a, size, size, alpha=False, float_buffer=False)
    for n in names:
        for s in O[n].material_slots:
            nt = s.material.node_tree; t = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage'); t.name = 'BAKE'; t.image = im; nt.nodes.active = t
    sel(names)
    bpy.ops.object.bake(type='AO', margin=6, use_clear=True)
    im.filepath_raw = f'{D}/ao_{a}.png'; im.file_format = 'PNG'; im.save(); print('baked', a, flush=True)
    for n in names:
        for s in O[n].material_slots: s.material.node_tree.nodes.remove(s.material.node_tree.nodes['BAKE']) if 'BAKE' in s.material.node_tree.nodes else None
sc.render.bake.target = 'VERTEX_COLORS'
for n in VERT:
    if n == 'logo': continue
    me = O[n].data; c = me.color_attributes.new('Color', 'BYTE_COLOR', 'POINT'); me.color_attributes.active_color = c
    sel([n]); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); print('vertex', n, flush=True)
bpy.ops.object.select_all(action='DESELECT')
for n in ATLAS['big'][0] + KEYS + VERT:
    O[n].select_set(True); O[n].location = (0, 0, 0); O[n].rotation_euler = (0, 0, 0)
bpy.ops.export_scene.gltf(filepath=D + '/raw.glb', use_selection=True, export_yup=True, export_apply=False, export_materials='EXPORT', export_image_format='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_tangents=False, export_animations=False)
print('DONE', flush=True)
