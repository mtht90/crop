"""Backdrop of the expedition menu: the gate, rendered out of KayKit's pieces (CC0). usage: python gate.py <Models/gltf folder> <out.png> [scale %] [samples]"""
import bpy, sys, os, math
SRC, OUT = sys.argv[1:3]; PC = int(sys.argv[3]) if len(sys.argv) > 3 else 100; SM = int(sys.argv[4]) if len(sys.argv) > 4 else 96
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
COL = {'Stone': (.30, .33, .50), 'StoneDark': (.17, .19, .33), 'BlueDark': (.45, .06, .16), 'BlueLight': (.95, .62, .25)}; cache = {}
def put(n, x, y, z=0, rot=0, k=1.0):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, ('../Characters/gltf/extra heads/' if n == 'skull' else '') + n + '.gltf.glb')); o = [o for o in bpy.context.selected_objects if o.type == 'MESH'][0]
    o.parent = None; o.rotation_mode = 'XYZ'; o.rotation_euler = (0, 0, rot); o.scale = [v * k for v in o.matrix_world.to_scale()]; o.location = (x, y, z)
    for s in o.material_slots:
        c = COL.get(s.material.name.split('.')[0]); b = next(q for q in s.material.node_tree.nodes if q.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = .85; b.inputs['Metallic'].default_value = 0
        if c: b.inputs['Base Color'].default_value = (*c, 1)
    return o
def light(kind, loc, e, col, size=.3):
    l = bpy.data.lights.new('l', kind); l.energy = e; l.color = col
    if kind == 'POINT': l.shadow_soft_size = size
    if kind == 'AREA': l.size = size
    o = bpy.data.objects.new('l', l); o.location = loc; sc.collection.objects.link(o); return o
for ix in range(-3, 4):
    for iy in range(-4, 1): put('tileBrickA_medium', ix * 4, iy * 4 + 1, -1, (ix + iy) % 2 * math.pi / 2)
put('wall_door', 0, .3, 0, 0, 1.75)
for s in (-1, 1):
    put('wall', s * 6.6, 0); put('wall', s * 9, 0); put('pillar', s * 3.7, -.8); put('torchWall', s * 3.7, -1.62, 2.35)
    put('banner', s * 5.2, -.95, 3.6, 0, 1.1); light('POINT', (s * 3.7, -2.4, 3.5), 330, (1, .47, .16), .25)
    for z in (4, 8): put('wall', s * 6.6, 0, z)
    put('wall', s * 2, .3, 7); put('wall', s * 2, .3, 11)
    put('pillar', s * 3.7, -.8, 4)
    put('wall', s * 8.2, -4, 0, s * -math.pi / 2); put('wall', s * 8.2, -4, 4, s * -math.pi / 2)
put('chest_rare', -2.7, -4.2, 0, .35); put('chestTop_rare', -2.7, -4.2, .6, .35); put('coinsMedium', -1.9, -4.9, 0, 0, .9); put('coinsMedium', -3.6, -5.1, 0, 2, .8); put('barrel', 2.9, -3.2, .42); put('barrel', 3.9, -3.4, .42, 1); put('crate', 3.3, -4.6, .53, .3); put('skull', 2.1, -5.1, .02, -.5, .45); put('skull', 2.6, -5.5, .02, .4, .38); put('potB_decorated', -4.1, -3.6, 0); put('spellBook', 3.3, -4.6, 1.26, .5)
fl = bpy.data.materials.new('f'); fl.use_nodes = True; n = fl.node_tree; em = n.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (1, .55, .16, 1); em.inputs[1].default_value = 3; n.links.new(em.outputs[0], n.nodes['Material Output'].inputs[0])
for s in (-1, 1):
    for r, z in ((.24, 3.35), (.17, 3.6), (.09, 3.82)): bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(s * 3.7, -2.15, z)); bpy.context.object.scale[2] = 1.5; bpy.context.object.data.materials.append(fl); bpy.context.object.visible_shadow = False
# light pours out of the gate
e = bpy.data.materials.new('e'); e.use_nodes = True; n = e.node_tree; em = n.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (.45, .72, 1, 1); em.inputs[1].default_value = 1.15; n.links.new(em.outputs[0], n.nodes['Material Output'].inputs[0])
bpy.ops.mesh.primitive_plane_add(size=9, location=(0, 2.6, 3), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(e)
a = light('AREA', (0, 1.2, 2.6), 800, (.5, .74, 1), 3); a.rotation_euler = (math.radians(-68), 0, 0); a.rotation_euler = (math.radians(75), 0, math.pi)
a = light('AREA', (0, -13, 9), 330, (.75, .72, 1), 8); a.rotation_euler = (math.radians(55), 0, 0)
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; b = sc.world.node_tree.nodes['Background']; b.inputs[0].default_value = (.16, .15, .42, 1); b.inputs[1].default_value = .55
c = bpy.data.cameras.new('c'); c.lens = 23.5; c.sensor_fit = 'HORIZONTAL'; c.sensor_width = 24; co = bpy.data.objects.new('c', c); co.location = (0, -11.4, 2.5); co.rotation_euler = (math.radians(91), 0, 0); c.shift_y = .02; sc.collection.objects.link(co); sc.camera = co
sc.render.engine = 'CYCLES'; sc.cycles.samples = SM; sc.cycles.max_bounces = 4
try: sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception as x: print('no denoiser', x)
sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x = 864; sc.render.resolution_y = 1360; sc.render.resolution_percentage = PC; sc.render.filepath = OUT; bpy.ops.render.render(write_still=True)
