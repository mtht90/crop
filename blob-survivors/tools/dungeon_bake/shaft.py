"""The expedition menu: the dungeon cut open, five rooms one below the other, seamless from the fifth back to the first. Out of KayKit's pieces (CC0).
usage: python shaft.py <Models/gltf folder> <out.png> <scale %> <samples>"""
import bpy, sys, os, math
SRC, OUT, PC, SM = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
lin = lambda h: tuple(((int(h[i:i+2], 16) / 255) ** 2.2) for i in (1, 3, 5))
H = [('#8d9bc6','#4d5a86',('#3f6fc4','#9cc3f2'),(1,.5,.17)),('#d8b47e','#94683f',('#b23a3a','#f2c46a'),(1,.62,.2)),('#7fb39b','#406b5c',('#3f7f5a','#b6e08a'),(.35,1,.6)),('#a18fdc','#5a4a94',('#6a3fb0','#e0b4ff'),(.5,.5,1)),('#cc8a80','#74404a',('#8c1f3a','#ff9a6a'),(1,.28,.1))]
mats = {}; meshes = {}
def tint(m, h):
    n = m.name.split('.')[0]; key = (n, h if n in ('Stone','StoneDark','BlueDark','BlueLight') else -1)
    if key in mats: return mats[key]
    m = m.copy(); b = next(q for q in m.node_tree.nodes if q.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = .8; b.inputs['Metallic'].default_value = 0; c = {'Stone': H[h][0], 'StoneDark': H[h][1], 'BlueDark': H[h][2][0], 'BlueLight': H[h][2][1]}.get(n)
    if c: b.inputs['Base Color'].default_value = (*lin(c), 1)
    if n == 'Gold': b.inputs['Base Color'].default_value = (.95,.55,.08,1); b.inputs['Roughness'].default_value = .35; b.inputs['Metallic'].default_value = .35
    m.name = n + '.x'; mats[key] = m; return m
def put(h, n, x, y, z=0, rot=0, k=1.0, kz=None):
    if n not in meshes:
        bpy.ops.object.select_all(action='DESELECT'); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, ('../Characters/gltf/extra heads/' if n == 'skull' else '') + n + '.gltf.glb')); o = [o for o in bpy.context.selected_objects if o.type == 'MESH'][0]; me = o.data.copy(); me.transform(o.matrix_world); meshes[n] = me
        for q in list(bpy.context.selected_objects): bpy.data.objects.remove(q)
    me = meshes[n].copy(); o = bpy.data.objects.new(n, me); sc.collection.objects.link(o)
    for i, m in enumerate(me.materials): me.materials[i] = tint(m, h)
    o.rotation_euler = (0, 0, rot); o.scale = (k, k, kz or k); o.location = (x, y, z - DZ * R); return o
def light(kind, loc, e, col, size=.3, rot=None):
    l = bpy.data.lights.new('l', kind); l.energy = e; l.color = col
    if kind == 'POINT': l.shadow_soft_size = size
    else: l.size = size
    o = bpy.data.objects.new('l', l); o.location = (loc[0], loc[1], loc[2] - DZ * R); sc.collection.objects.link(o)
    if rot: o.rotation_euler = rot
DZ = 5.0
fl = {}
def flame(x, y, z, c):
    k = str(c)
    if k not in fl: m = bpy.data.materials.new('f'); m.use_nodes = True; n = m.node_tree; em = n.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (*[v ** .6 for v in c], 1); em.inputs[1].default_value = 1.7; n.links.new(em.outputs[0], n.nodes['Material Output'].inputs[0]); fl[k] = m
    for r, d in ((.17, 0), (.12, .17), (.06, .32)): bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z + d - DZ * R)); o = bpy.context.object; o.scale[2] = 1.5; o.data.materials.append(fl[k]); o.visible_shadow = False
for R in range(-1, 6):
    h = R % 5; f = H[h][3]
    for ix in (-1.5, -.5, .5, 1.5): put(h, 'tileBrickA_medium', ix * 4, -2.2, -1.02, 0, .985)
    # the front of the slab: long courses of blocks
    for ix in range(-2, 3): put(h, 'wall', ix * 4, -3.62, -1.1, 0, 1, .262)
    bk = bpy.data.materials.new('bk'); bk.use_nodes = True; n = bk.node_tree; em = n.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (*[v * .10 + .015 for v in lin(H[h][0])], 1); n.links.new(em.outputs[0], n.nodes['Material Output'].inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 1.5, 1.6 - DZ * R), rotation=(math.pi / 2, 0, 0)); o = bpy.context.object; o.scale = (16, 5.4, 1); o.data.materials.append(bk); o.visible_diffuse = False
    row = ['wall', 'wall_door' if h in (0, 2) else 'wall_windowGate' if h in (1,4) else 'wall', 'wall']
    put(h, 'wall', -5, 0); put(h, 'wall', 5, 0); put(h, 'wall', -7, 0); put(h, 'wall', 7, 0)
    put(h, {0:'wall_door',1:'wall_windowGate',2:'wall_gate',3:'wall',4:'wall_windowGate'}[h], 0, 0) if h not in (2,3) else [put(h, 'wall_gate' if h == 2 else 'wall', s, 0) for s in (-2, 2)]
    for s in (-1, 1):
        put(h, 'pillar', s * 4.9, -3.3, 0, 0, .95, 1.0); put(h, 'torchWall', s * 2.95, -.78, 2.0); flame(s * 2.95, -1.25, 2.95, f); light('POINT', (s * 2.95, -1.7, 2.9), 150, f, .2)
        put(h, 'banner', s * 4.05, -.72, 3.0, 0, .72)
    # treasure on the right grows with the depth
    ch = ['chest_common','chest_uncommon','chest_uncommon','chest_rare','chest_rare'][h]; put(h, ch, 2.9, -2.4, 0, -.25, 1.15); t = put(h, ch.replace('chest_', 'chestTop_'), 2.9, -2.4 + .35, .75, -.25, 1.15); t.rotation_euler[0] = -.75
    put(h, 'coinsMedium', 2.85, -2.45, .52, 0, .95)
    if h > 0: put(h, 'coinsLarge', 3.75, -2.9, 0, 1, .7)
    if h > 1: put(h, 'coinsMedium', 2.1, -3.3, 0, 2, .8)
    if h > 2: put(h, 'coinsLarge', 2.0, -2.2, 0, 2.4, .75); put(h, 'artifact', 3.75, -2.9, .75, .4, 1.1)
    for n, x, y, z, r, k in {0: [('barrel',-3.9,-1.5,.4,0,1),('crate',-3.0,-1.4,.5,.2,1)], 1: [('potB_decorated',-3.8,-1.5,0,0,1),('lootSackA',-3.0,-1.7,0,.4,1)], 2: [('skull',-3.8,-2,.1,-.5,.7),('barrelDark',-3.0,-1.5,.4,.4,1),('skull',-3.2,-2.7,.1,.4,.6)], 3: [('bookcaseWideFilled',-3.0,-1.0,0,0,1.1),('bookcaseWideFilled',0,-1.0,0,0,1.1),('bookA',-3.6,-2.5,0,.6,1.2)], 4: [('weaponRack',-3.4,-1.4,0,.2,1.2),('skull',-2.6,-2.4,.1,.4,.7)]}[h]:
        put(h, n, x, y, z, r, k)
    light('AREA', (0, -3.4, 3.6), 110, tuple(.55 + .45 * v for v in f), 5, (math.radians(25), 0, 0))
R = 0
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; b = sc.world.node_tree.nodes['Background']; b.inputs[0].default_value = (.62, .60, .85, 1); b.inputs[1].default_value = .95
a = math.radians(14); W = 10.4; V = DZ * math.cos(a)
c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.sensor_fit = 'HORIZONTAL'; c.ortho_scale = W; co = bpy.data.objects.new('c', c); co.rotation_euler = (math.pi / 2 - a, 0, 0); sc.collection.objects.link(co); sc.camera = co; c.clip_end = 300
# frame: exactly five rooms high, top edge = the ceiling line of room 0 (front edge of the slab above)
ztop = DZ - 1.1; ycut = -4.35; up = lambda y, z: z * math.cos(a) + y * math.sin(a); mid = up(ycut, ztop) - 2.5 * V
co.location = (0, -60 * math.cos(a) - mid * math.sin(a) * -1, 0); fw = (0, math.cos(a), -math.sin(a)); u = (0, math.sin(a), math.cos(a)); co.location = tuple(u[i] * mid - fw[i] * 60 for i in range(3))
sc.render.engine = 'CYCLES'; sc.cycles.samples = SM; sc.cycles.max_bounces = 3; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x = 1080; sc.render.resolution_y = round(1080 * 5 * V / W); sc.render.resolution_percentage = PC; sc.render.filepath = OUT; print('SIZE', sc.render.resolution_x, sc.render.resolution_y); bpy.ops.render.render(write_still=True)
