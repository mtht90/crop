import bpy, bmesh, math, os, sys
from mathutils import Vector

T = '/tmp/claude-0/s/232351638511/scratchpad/tex'
OUT = '/tmp/claude-0/s/232351638511/scratchpad/preview/models'
IMG = '/tmp/claude-0/s/232351638511/scratchpad/preview/img'

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

def img(p):
    return bpy.data.images.load(p, check_existing=True)

def pbr(name, color=None, normal=None, rough=None, base=None, roughv=0.6, metal=0.0, scale=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = roughv
    b.inputs['Metallic'].default_value = metal
    if base: b.inputs['Base Color'].default_value = (*base, 1)
    uv = None
    if scale != 1.0:
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (scale, scale, scale)
        nt.links.new(tc.outputs['UV'], mp.inputs['Vector']); uv = mp.outputs['Vector']
    def tex(p, cs):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(p)
        t.image.colorspace_settings.name = cs
        if uv: nt.links.new(uv, t.inputs['Vector'])
        return t
    if color:
        nt.links.new(tex(color, 'sRGB').outputs['Color'], b.inputs['Base Color'])
    if rough:
        nt.links.new(tex(rough, 'Non-Color').outputs['Color'], b.inputs['Roughness'])
    if normal:
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tex(normal, 'Non-Color').outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m

felt = pbr('Felt', f'{T}/felt_green.jpg', f'{T}/Fabric030/Fabric030_1K-JPG_NormalGL.jpg', roughv=0.95, scale=4)
leather = pbr('Leather', f'{T}/Leather026/Leather026_1K-JPG_Color.jpg', f'{T}/Leather026/Leather026_1K-JPG_NormalGL.jpg',
              f'{T}/Leather026/Leather026_1K-JPG_Roughness.jpg', scale=3)
wood = pbr('Wood', f'{T}/dark_wood/Diffuse.jpg', f'{T}/dark_wood/nor_gl.jpg', f'{T}/dark_wood/Rough.jpg', scale=2)
gold = pbr('Brass', base=(0.85, 0.62, 0.28), roughv=0.3, metal=1.0)

RX, RY = 1.05, 0.80   # felt half-axes (table ~2.5m x 2.0m with rail)
H = 0.76

def ellipse_ring(name, rx, ry, w_in, w_out, z0, z1, mat, seg=128):
    """flat ring (annulus) extruded between z0..z1, following ellipse, inner offset w_in, outer w_out"""
    bm = bmesh.new()
    inner, outer = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for lst, k in ((inner, w_in), (outer, w_out)):
            for z in (z0, z1):
                pass
    # build as lathe-like quad strips
    rings = []
    profile = [(w_in, z0), (w_out, z0), (w_out, z1), (w_in, z1)]
    for i in range(seg):
        a = 2 * math.pi * i / seg
        cx, cy = rx * math.cos(a), ry * math.sin(a)
        nx, ny = math.cos(a) / rx, math.sin(a) / ry
        l = math.hypot(nx, ny); nx, ny = nx / l, ny / l
        rings.append([bm.verts.new((cx + nx * o, cy + ny * o, z)) for o, z in profile])
    for i in range(seg):
        r0, r1 = rings[i], rings[(i + 1) % seg]
        for j in range(4):
            bm.faces.new((r0[j], r1[j], r1[(j + 1) % 4], r0[(j + 1) % 4]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scn.collection.objects.link(ob)
    me.materials.append(mat)
    return ob

def ellipse_tube(name, rx, ry, offset, z, r, mat, seg=160, rseg=24, flat=0.75):
    bm = bmesh.new(); rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        cx, cy = rx * math.cos(a), ry * math.sin(a)
        nx, ny = math.cos(a) / rx, math.sin(a) / ry
        l = math.hypot(nx, ny); nx, ny = nx / l, ny / l
        ring = []
        for j in range(rseg):
            t = 2 * math.pi * j / rseg
            o = offset + r * math.cos(t); h = z + r * flat * math.sin(t)
            ring.append(bm.verts.new((cx + nx * o, cy + ny * o, h)))
        rings.append(ring)
    for i in range(seg):
        r0, r1 = rings[i], rings[(i + 1) % seg]
        for j in range(rseg):
            bm.faces.new((r0[j], r1[j], r1[(j + 1) % rseg], r0[(j + 1) % rseg]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); scn.collection.objects.link(ob); me.materials.append(mat)
    return ob

def ellipse_disc(name, rx, ry, z, mat, seg=128):
    bm = bmesh.new()
    vs = [bm.verts.new((rx * math.cos(2 * math.pi * i / seg), ry * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)]
    bm.faces.new(vs)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scn.collection.objects.link(ob); me.materials.append(mat)
    # planar UV
    uvl = me.uv_layers.new()
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co
        uvl.data[loop.index].uv = (co.x / (2 * rx) + 0.5, co.y / (2 * ry) + 0.5)
    return ob

def planar_uv(ob, s=1.0):
    me = ob.data
    uvl = me.uv_layers.new() if not me.uv_layers else me.uv_layers[0]
    for poly in me.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if abs(n.z) > 0.7: u, v = co.x, co.y
            else: u, v = math.atan2(co.y, co.x) * 1.2, co.z
            uvl.data[li].uv = (u * s, v * s)

# felt top
ellipse_disc('Felt', RX + 0.02, RY + 0.02, H, felt)
# gold betting line
ellipse_ring('BetLine', RX * 0.62, RY * 0.62, 0.0, 0.012, H + 0.0005, H + 0.0012, gold)
# wooden racetrack
rt = ellipse_ring('Racetrack', RX, RY, 0.0, 0.16, H, H + 0.012, wood); planar_uv(rt, 1.0)
# padded leather rail
ellipse_tube('Rail', RX, RY, 0.24, H + 0.035, 0.085, leather)
# apron / skirt
ap = ellipse_ring('Apron', RX, RY, 0.18, 0.30, H - 0.14, H - 0.01, wood); planar_uv(ap, 1.0)
# underside panel
ellipse_disc('Under', RX + 0.25, RY + 0.25, H - 0.14, wood)
# pedestal
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.16, depth=H - 0.16, location=(0, 0, (H - 0.16) / 2 + 0.02))
ped = bpy.context.object; ped.name = 'Pedestal'; ped.data.materials.append(wood); planar_uv(ped, 2)
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.55, depth=0.04, location=(0, 0, 0.02))
base = bpy.context.object; base.name = 'Base'; base.scale = (1.0, 0.75, 1); base.data.materials.append(wood); planar_uv(base, 2)
for o in (ped, base):
    for p in o.data.polygons: p.use_smooth = False

table_objs = list(scn.collection.objects)
for o in table_objs: o.select_set(True)
bpy.context.view_layer.objects.active = table_objs[0]
bpy.ops.object.join(); tbl = bpy.context.object; tbl.name = 'PokerTable'

# ---- chips ----
CR, CH = 0.0195, 0.0033
def make_chip(color):
    cap = pbr(f'ChipCap_{color}', f'{T}/chip_cap_{color}.png', roughv=0.45)
    side = pbr(f'ChipSide_{color}', f'{T}/chip_side_{color}.png', roughv=0.45)
    seg = 48
    bm = bmesh.new(); uvk = bm.loops.layers.uv.new()
    bot = [bm.verts.new((CR * math.cos(2 * math.pi * i / seg), CR * math.sin(2 * math.pi * i / seg), 0)) for i in range(seg)]
    top = [bm.verts.new((v.co.x, v.co.y, CH)) for v in bot]
    ft = bm.faces.new(top); ft.material_index = 0
    fb = bm.faces.new(list(reversed(bot))); fb.material_index = 0
    for f in (ft, fb):
        for l in f.loops: l[uvk].uv = (l.vert.co.x / (2 * CR) + 0.5, l.vert.co.y / (2 * CR) + 0.5)
    for i in range(seg):
        j = (i + 1) % seg
        f = bm.faces.new((bot[i], bot[j], top[j], top[i])); f.material_index = 1
        u0, u1 = i / seg, (i + 1) / seg
        for l, uv in zip(f.loops, ((u0, 0), (u1, 0), (u1, 1), (u0, 1))): l[uvk].uv = uv
    me = bpy.data.meshes.new(f'Chip_{color}'); bm.to_mesh(me); bm.free()
    me.materials.append(cap); me.materials.append(side)
    return me

chip_meshes = {c: make_chip(c) for c in ('white', 'red', 'blue', 'green', 'black')}

def place_stack(color, n, x, y, jitter=0.0012, name=None):
    import random
    obs = []
    for k in range(n):
        ob = bpy.data.objects.new(f'{name or color}_{k}', chip_meshes[color]); scn.collection.objects.link(ob)
        ob.location = (x + random.uniform(-jitter, jitter), y + random.uniform(-jitter, jitter), H + 0.0005 + k * CH)
        ob.rotation_euler.z = random.uniform(0, 6.28)
        obs.append(ob)
    return obs

# export table alone
bpy.ops.object.select_all(action='DESELECT'); tbl.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/poker_table.glb', use_selection=True, export_format='GLB',
                          export_image_format='JPEG', export_jpeg_quality=82)

# chip set (one chip each, side by side, at origin) for export
chips_export = []
for i, c in enumerate(chip_meshes):
    ob = bpy.data.objects.new(f'Chip_{c}', chip_meshes[c]); scn.collection.objects.link(ob)
    ob.location = ((i - 2) * 0.05, 0, 0); chips_export.append(ob)
bpy.ops.object.select_all(action='DESELECT')
for o in chips_export: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/poker_chips.glb', use_selection=True, export_format='GLB', export_image_format='AUTO')
for o in chips_export: bpy.data.objects.remove(o)

# ---- preview scene ----
import random; random.seed(3)
seats = [(0, -RY + 0.12), (-RX + 0.2, 0), (RX - 0.2, 0), (0, RY - 0.12)]
cols = ['red', 'blue', 'green', 'black', 'white']
for sx, sy in seats:
    for k, c in enumerate(cols[:4]):
        dx = (k - 1.5) * 0.045
        if abs(sy) > abs(sx): place_stack(c, random.randint(5, 14), sx + dx, sy * 0.88)
        else: place_stack(c, random.randint(5, 14), sx * 0.88, sy + dx)
place_stack('black', 6, 0.05, 0.02); place_stack('red', 9, -0.04, 0.0); place_stack('green', 4, 0.0, -0.05)

world = bpy.data.worlds.new('W'); scn.world = world; world.use_nodes = True
env = world.node_tree.nodes.new('ShaderNodeTexEnvironment'); env.image = img(f'{T}/hdri_aft_lounge_1k.hdr')
bg = world.node_tree.nodes['Background']; bg.inputs['Strength'].default_value = 0.6
world.node_tree.links.new(env.outputs['Color'], bg.inputs['Color'])

floor_m = pbr('Floor', base=(0.05, 0.012, 0.02), roughv=0.95)
bpy.ops.mesh.primitive_plane_add(size=40); bpy.context.object.data.materials.append(floor_m)

ld = bpy.data.lights.new('Key', 'AREA'); ld.energy = 260; ld.size = 1.2; ld.color = (1, 0.9, 0.75)
lo = bpy.data.objects.new('Key', ld); scn.collection.objects.link(lo); lo.location = (0, 0, 2.6)

cam_d = bpy.data.cameras.new('Cam'); cam_d.lens = 32
cam = bpy.data.objects.new('Cam', cam_d); scn.collection.objects.link(cam); scn.camera = cam

scn.render.engine = 'CYCLES'; scn.cycles.samples = int(os.environ.get('SAMPLES', '64')); scn.cycles.device = 'CPU'
try: scn.cycles.use_denoising = True
except Exception: pass
scn.render.image_settings.file_format = 'JPEG'; scn.render.image_settings.quality = 88
scn.view_settings.view_transform = 'Standard'; scn.view_settings.look = 'None'; scn.view_settings.exposure = -0.3

def shot(name, loc, target, res=(1280, 720)):
    scn.render.resolution_x, scn.render.resolution_y = res
    cam.location = loc
    d = Vector(target) - Vector(loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    scn.render.filepath = f'{IMG}/{name}.jpg'; bpy.ops.render.render(write_still=True)

shot('blender_table_overview', (2.4, -2.6, 2.3), (0, 0, 0.55))
shot('blender_table_pov', (0, -RY - 0.45, H + 0.45), (0, 0.15, H))
cam_d.lens = 85
shot('blender_chips_close', (0.25, -0.5, H + 0.22), (0.0, -0.0, H + 0.01))
print('DONE')
