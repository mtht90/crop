# アプリのアイコン用に、Kenney の寿司(CC0)を皿に載せて斜め上から撮る(背景は透明)
# 使い方: blender -b --python scripts/render_icon.py -- <sushi-salmon.glb> <plate.glb> <out.png>
import bpy, sys, math, mathutils
sushi, plate, out = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def imp(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]

def bounds(objs):
    pts = [o.matrix_world @ mathutils.Vector(c) for o in objs if o.type == 'MESH' for c in o.bound_box]
    lo = mathutils.Vector([min(p[i] for p in pts) for i in range(3)])
    hi = mathutils.Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi

def place(objs, scale, z):
    root = bpy.data.objects.new('root', None)
    sc.collection.objects.link(root)
    for o in objs:
        if o.parent is None: o.parent = root
    root.scale = (scale,) * 3
    bpy.context.view_layer.update()
    lo, hi = bounds(objs)
    root.location = (-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, z - lo.z)
    bpy.context.view_layer.update()
    return root

p = imp(plate)
# 皿はゲームと同じ淡い青
for o in p:
    for m in getattr(o.data, 'materials', []) or []:
        if m and m.use_nodes:
            b = m.node_tree.nodes.get('Principled BSDF')
            if b:
                for l in list(b.inputs['Base Color'].links): m.node_tree.links.remove(l)
                b.inputs['Base Color'].default_value = (0.40, 0.48, 0.75, 1)
lo, hi = bounds(p)
place(p, 2.4 / (hi.x - lo.x), 0)
_, ph = bounds(p)
s = imp(sushi)
lo, hi = bounds(s)
r = place(s, 1.75 / max(hi.x - lo.x, hi.y - lo.y), ph.z - 0.02)
r.rotation_euler = (0, 0, math.radians(25))

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 2.75
d = mathutils.Vector((0, -1, 0.9)).normalized() * 10
cam.location = d + mathutils.Vector((0, 0, 0.25))
cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam

for loc, e in (((3, -4, 6), 2.2), ((-4, -2, 3), 0.6)):
    l = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    l.data.energy = e
    sc.collection.objects.link(l)
    l.rotation_euler = (-mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); sc.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1, 0.95, 0.88, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.35

sc.render.engine = 'CYCLES'
sc.cycles.samples = 64
sc.cycles.device = 'CPU'
sc.render.film_transparent = True
sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x = sc.render.resolution_y = 1024
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
