"""Seamless 9 m stone floor (grey, tinted at runtime), rendered from above out of KayKit's brick tiles. usage: python floor.py <Models/gltf folder> <out.png>"""
import bpy, sys, os, math, random
SRC, OUT = sys.argv[1:3]; random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
m = bpy.data.materials.new('s'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1
oi = nt.nodes.new('ShaderNodeNewGeometry'); r = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(oi.outputs['Random Per Island'], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Base Color'])
r.color_ramp.elements[0].color = (.27, .27, .27, 1); r.color_ramp.elements[1].color = (.46, .46, .46, 1)
gap = bpy.data.materials.new('g'); gap.use_nodes = True; gap.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.13, .13, .13, 1)
K = 0.75
def put(n, x, y, rot):
    bpy.ops.object.select_all(action='DESELECT'); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, n + '.gltf.glb')); o = [o for o in bpy.context.selected_objects if o.type == 'MESH'][0]
    o.parent = None; o.rotation_mode = 'XYZ'; o.rotation_euler = (0, 0, rot); o.scale = (K, K, K); o.location = (x, y, 0)
    for s in o.material_slots: s.material = m if 'Dark' in s.material.name else gap
for ix in range(-1, 3):
    for iy in range(-1, 3): put('tileBrickA_large', ix * 4.5, iy * 4.5, ((ix % 2) * 1 + (iy % 2) * 2) * math.pi / 2)
s = bpy.data.lights.new('s', 'SUN'); s.energy = 2.2; s.angle = 0.6; so = bpy.data.objects.new('s', s); so.rotation_euler = (0.55, 0.35, 0); sc.collection.objects.link(so)
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.75
c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = 9; co = bpy.data.objects.new('c', c); co.location = (2.25, 2.25, 10); sc.collection.objects.link(co); sc.camera = co
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = False; sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x = sc.render.resolution_y = 1024; sc.render.filepath = OUT; bpy.ops.render.render(write_still=True)
