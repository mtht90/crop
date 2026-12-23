"""Bakes one OpenGameArt monster into public/assets/mon2/<id>.bin + .webp (see src/core/assets.ts loadMon2).

usage: python -I bake.py <configs.py> <id> <source dir> <out dir>      needs: pip install bpy pillow numpy
Every clip is sampled from the original rig at about 26 fps and then turned into one small skeleton (ssdr.py), so all
monsters look the same to the game: rest mesh, 4 bone weights per vertex, bone matrices per frame, one texture.
Source files are opened with script execution disabled.
"""
import bpy, sys, os, json, math, struct, runpy
import numpy as np
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(sys.argv[1])))

cfgfile, ID, SRC, OUT = sys.argv[1:5]
CFG = runpy.run_path(cfgfile)
C = CFG['MON'][ID]
f = os.path.join(SRC, C['file'])
if f.endswith('.blend'): bpy.ops.wm.open_mainfile(filepath=f, use_scripts=False, load_ui=False)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if f.endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=f)
    elif f.endswith('.obj'): bpy.ops.wm.obj_import(filepath=f)
    else: bpy.ops.import_scene.gltf(filepath=f)
sc = bpy.context.scene; vl = bpy.context.view_layer
if vl.objects.active and vl.objects.active.mode != 'OBJECT':
    vl.objects.active.hide_viewport = False; bpy.ops.object.mode_set(mode='OBJECT')
D = bpy.data.objects

def unhide(lc):
    lc.exclude = False; lc.hide_viewport = False; lc.collection.hide_viewport = False
    for c in lc.children: unhide(c)
unhide(vl.layer_collection)
for o in list(D):
    o.hide_viewport = False
    if o.type not in ('MESH', 'ARMATURE', 'EMPTY'): D.remove(o); continue
    if o.type == 'MESH' and not C.get('objanim'): o.animation_data_clear()
    o.hide_viewport = False; o.hide_render = False
    try: o.hide_set(False)
    except Exception: pass
objs = [D[n] for n in C['objs']] if C.get('objs') else [o for o in D if o.type == 'MESH']
if C.get('setup'): C['setup'](bpy, D, sc)
if C.get('gskin'):
    import rig
    gsk = rig.gltf_skin(f, objs, C['gskin'], **{k: C[k] for k in ('over', 'pre', 'stick', 'face', 'rest') if k in C})
hi = []
if C.get('swap'):  # same model, another colour set
    for a_, b_ in C['swap'].items():
        for o in objs:
            for s in o.material_slots:
                if s.material and s.material.name == a_: s.material = bpy.data.materials[b_]
if C.get('hi'):  # glTF splits vertices at texture seams: weld before simplifying, and keep the original to bake from
    import bmesh
    for o in objs:
        if o.data.users > 1: o.data = o.data.copy()
        b = bmesh.new(); b.from_mesh(o.data); ext = max((v.co for v in b.verts), key=lambda c: c.length).length; bmesh.ops.remove_doubles(b, verts=b.verts, dist=ext * 1e-5); b.to_mesh(o.data); b.free()
        c = o.copy(); c.data = o.data.copy(); sc.collection.objects.link(c); c.data.uv_layers.active.name = 'src'; hi.append(c)
total = 0
for o in objs:
    if o.data.users > 1: o.data = o.data.copy()
    for m in list(o.modifiers):  # half models are completed, everything else but the skeleton goes
        if m.type == 'MIRROR':
            vl.objects.active = o; m.use_clip = True
            while o.modifiers[0] != m: bpy.ops.object.modifier_move_up(modifier=m.name)
            bpy.ops.object.modifier_apply(modifier=m.name)
        elif m.type != 'ARMATURE': o.modifiers.remove(m)
    o.data.calc_loop_triangles(); total += len(o.data.loop_triangles)
if C.get('tris') and total > C['tris']:  # reduce the bind mesh, vertex weights are kept
    r = C['tris'] / total
    for o in objs:
        if len(o.data.loop_triangles) < 60 or o.data.shape_keys: continue
        vl.objects.active = o; m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True
        while o.modifiers[0] != m: bpy.ops.object.modifier_move_up(modifier='dec')
        bpy.ops.object.modifier_apply(modifier='dec')

def setact(clip):
    for a in [o for o in D if o.type == 'ARMATURE']:
        n = clip.get('act')
        if n is None: continue
        if clip.get('arm') and a.name != clip['arm']: continue
        if not a.animation_data: a.animation_data_create()
        ac = bpy.data.actions[n]; a.animation_data.action = ac
        if ac.slots: a.animation_data.action_slot = ac.slots[0]
        for t in a.animation_data.nla_tracks: t.mute = True

def frame(t):
    sc.frame_set(math.floor(t), subframe=t - math.floor(t)); vl.update()
    dg = bpy.context.evaluated_depsgraph_get(); V = []
    for o in objs:
        e = o.evaluated_get(dg); me = e.to_mesh(); a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a)
        M = np.array(e.matrix_world); V.append(a.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]); e.to_mesh_clear()
    return np.concatenate(V)

for n, path in C.get('tex', []):  # one image for every material of an object
    m = bpy.data.materials.new('tex_' + n); D[n].data.materials.clear(); D[n].data.materials.append(m); C.setdefault('mats', {})[m.name] = path
    for p in D[n].data.polygons: p.material_index = 0
if C.get('autotex'):  # <mesh name>_BaseColor.png next to the model
    for o in objs:
        q = C['autotex'] + o.name.split('.')[0] + '_BaseColor.png'; m = bpy.data.materials.new('tex_' + o.name); o.data.materials.clear(); o.data.materials.append(m); print('AUTOTEX', o.name, os.path.exists(os.path.join(SRC, q)))
        for p in o.data.polygons: p.material_index = 0
        C.setdefault('mats', {})[m.name] = q if os.path.exists(os.path.join(SRC, q)) else (.4, .35, .3)
# ---- one joined mesh in the base pose
clips = dict(C['clips']); order = ['walk', 'attack'] + [k for k in clips if k not in ('walk', 'attack')]
if C.get('prep'): C['prep'](bpy, D, sc)
setact(clips['walk']); base = frame(clips['walk'].get('r', [1, 1])[0])
verts = []; faces = []; mats = []; matidx = []; uvs = []; off = 0; smooth = []
for o in objs:
    me = o.data; uvn = (C.get('uv') or {}).get(o.name); ul = me.uv_layers.get(uvn) if uvn else (me.uv_layers.active or me.uv_layers[0] if me.uv_layers else None)
    flip = o.matrix_world.determinant() < 0
    for p in me.polygons:
        li = list(p.loop_indices); 
        if flip: li.reverse()
        mt = me.materials[p.material_index] if p.material_index < len(me.materials) else None
        u2 = None
        if C.get('uvmat') and mt and mt.name in C['uvmat']: u2 = me.uv_layers[C['uvmat'][mt.name]]
        faces.append([off + me.loops[l].vertex_index for l in li])
        uvs += [tuple((u2 or ul).data[l].uv) if (u2 or ul) else (0, 0) for l in li]
        k = (mt.name if mt else '-'); 
        if k not in mats: mats.append(k)
        matidx.append(mats.index(k))
    off += len(me.vertices)
J = bpy.data.meshes.new('J'); J.from_pydata([tuple(v) for v in base], [], faces); assert len(J.polygons) == len(faces), 'faces dropped'
for k in mats: J.materials.append(bpy.data.materials.get(k) or bpy.data.materials.new(k))
J.polygons.foreach_set('material_index', matidx); J.polygons.foreach_set('use_smooth', [True] * len(faces))
u = J.uv_layers.new(name='src'); u.data.foreach_set('uv', np.array(uvs, np.float32).ravel())
J.set_sharp_from_angle(angle=math.radians(C.get('sharp', 50))); J.update()
jo = D.new('J', J); sc.collection.objects.link(jo)
for o in objs: o.hide_render = True
if C.get('gskin'): C['gen'] = gsk(objs)
elif C.get('rig'):
    import rig
    C['gen'] = rig.make(C['rig'], base.astype(np.float64), np.array([t_ for f_ in faces for t_ in [(f_[0], f_[k], f_[k + 1]) for k in range(1, len(f_) - 1)]]), objs, D)

# ---- texture
size = C.get('size', 512)
def img(path):
    if path in bpy.data.images: return bpy.data.images[path]
    return bpy.data.images.load(os.path.join(SRC, path))
def material(name, spec):
    """spec: (r,g,b) linear, or 'image', or {'img','tint','col','noise','scale'}"""
    m = bpy.data.materials[name]; m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    s = spec if isinstance(spec, dict) else {'img': spec} if isinstance(spec, str) else {'col': spec}
    out = N('ShaderNodeOutputMaterial'); b = N('ShaderNodeBsdfDiffuse'); L(b.outputs[0], out.inputs[0]); col = None
    if s.get('img'):
        t = N('ShaderNodeTexImage'); t.image = img(s['img']); uv = N('ShaderNodeUVMap'); uv.uv_map = 'src'; mp = N('ShaderNodeMapping'); k = s.get('tile', 1); mp.inputs['Scale'].default_value = (k, k, 1); L(uv.outputs[0], mp.inputs[0]); L(mp.outputs[0], t.inputs[0]); col = t.outputs[0]
        if s.get('fill'):  # cut-out leaves: the gaps take a leaf colour
            x = N('ShaderNodeMixRGB'); L(t.outputs[1], x.inputs[0]); x.inputs[1].default_value = (*s['fill'], 1); L(col, x.inputs[2]); col = x.outputs[0]
        for path_, k_ in s.get('add', []):  # metal is almost black in specular/glossiness sets: its colour sits in the specular map
            t2 = N('ShaderNodeTexImage'); t2.image = img(path_); L(uv.outputs[0], t2.inputs[0]); x = N('ShaderNodeMixRGB'); x.blend_type = 'ADD'; x.inputs[0].default_value = k_; L(col, x.inputs[1]); L(t2.outputs[0], x.inputs[2]); col = x.outputs[0]
        if s.get('tint'):
            x = N('ShaderNodeMixRGB'); x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; L(col, x.inputs[1]); x.inputs[2].default_value = (*s['tint'], 1); col = x.outputs[0]
    else:
        n = N('ShaderNodeTexNoise'); tc = N('ShaderNodeTexCoord'); n.inputs['Scale'].default_value = s.get('scale', 9) / H0; n.inputs['Detail'].default_value = 5; L(tc.outputs['Object'], n.inputs[0])
        r = N('ShaderNodeValToRGB'); a = s.get('noise', 0.16); c = s['col']; e = r.color_ramp.elements; e[0].position = 0.33; e[1].position = 0.68; e[0].color = (*[max(0, v * (1 - a)) for v in c], 1); e[1].color = (*[min(1, v * (1 + a)) for v in c], 1)
        L(n.outputs[0], r.inputs[0]); col = r.outputs[0]
    L(col, b.inputs[0]); return m
H0 = float(np.ptp(base[:, 2])) or 1
from PIL import Image
if C.get('image'):  # the model has one texture: keep the original layout
    im = img(C['image']); w, h = im.size; px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px)
    pic = Image.fromarray((np.clip(px.reshape(h, w, 4)[::-1, :, :3], 0, 1) * 255 + .5).astype(np.uint8)); pic = pic.resize((min(w, size), min(h, size if w <= size else size * h // w)), Image.LANCZOS); uvname = 'src'
else:  # several materials: bake colour and soft contact shading into one new sheet
    def own(k):  # the image the material already uses for its colour, else its flat colour
        m = bpy.data.materials[k]
        for n in (m.node_tree.nodes if m.node_tree else []):
            if n.type == 'BSDF_PRINCIPLED':
                q = [l.from_node for l in n.inputs['Base Color'].links]
                while q:
                    x = q.pop()
                    if x.type == 'TEX_IMAGE' and x.image: return x.image.name
                    q += [l.from_node for i in x.inputs for l in i.links]
        for n in (m.node_tree.nodes if m.node_tree and not any(n.type == 'BSDF_PRINCIPLED' for n in m.node_tree.nodes) else []):  # unlit materials
            if n.type == 'TEX_IMAGE' and n.image: return n.image.name
        return tuple(m.diffuse_color[:3])
    dflt = {k: own(k) for k in mats}; print('MATS', dflt)
    for k in mats: material(k, (C.get('mats') or {}).get(k, dflt[k]))
    if hi:
        J.materials.clear(); lm = bpy.data.materials.new('low'); lm.use_nodes = True; J.materials.append(lm); J.polygons.foreach_set('material_index', [0] * len(J.polygons))
    a = J.uv_layers.new(name='atlas'); J.uv_layers.active = a; a.active_render = True
    bpy.ops.object.select_all(action='DESELECT'); vl.objects.active = jo; jo.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(78), island_margin=0.004); bpy.ops.object.mode_set(mode='OBJECT')
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.bake.margin = 6; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2
    if sc.world is None: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = H0 * 0.25
    def bake(kind, smp):
        im = bpy.data.images.new('b' + kind, size, size, float_buffer=False)
        for m in J.materials: n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n
        sc.cycles.samples = smp
        bpy.ops.object.bake(type=kind, **({'pass_filter': {'COLOR'}} if kind == 'DIFFUSE' else {})); px = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(px); return px.reshape(size, size, 4)[::-1, :, :3]
    if hi:
        for o in hi: o.hide_render = False; o.select_set(True)
        jo.select_set(True); vl.objects.active = jo; bk = sc.render.bake; bk.use_selected_to_active = True; bk.cage_extrusion = H0 * .02; bk.max_ray_distance = H0 * .06
    c = bake('DIFFUSE', 1)
    if hi:
        for o in hi: o.hide_render = True; o.select_set(False)
        sc.render.bake.use_selected_to_active = False
    ao = bake('AO', 16); c = c * (0.42 + 0.58 * np.clip(ao, 0, 1)); pic = Image.fromarray((np.clip(c, 0, 1) * 255 + .5).astype(np.uint8)); uvname = 'atlas'
g = C.get('gain')
if g: pic = Image.fromarray((np.clip((np.asarray(pic) / 255.) ** (1 / g[1]) * g[0], 0, 1) * 255).astype(np.uint8))
pic.save(f'{OUT}/{ID}.webp', quality=86, method=6)

# ---- split vertices where uv or hard edges differ
J.calc_loop_triangles(); nl = len(J.loops); lv = np.empty(nl, np.int32); J.loops.foreach_get('vertex_index', lv)
uvA = np.empty(nl * 2, np.float32); J.uv_layers[uvname].data.foreach_get('uv', uvA); uvA = uvA.reshape(-1, 2)
if C.get('image'): uvA = uvA if uvA.min() > -0.01 and uvA.max() < 1.01 else uvA  # tiling handled by RepeatWrapping
cn = np.empty(nl * 3, np.float32); J.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
key = np.concatenate([lv[:, None].astype(np.float64), np.round(uvA * 2048), np.round(cn * 6)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
tri = np.empty(len(J.loop_triangles) * 3, np.int32); J.loop_triangles.foreach_get('loops', tri); idx = inv[tri].reshape(-1, 3); nv = len(first)
# weld-degenerate triangles out
idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]

# ---- sample the clips
import ssdr
yaw = math.radians(C.get('yaw', 0)); R = np.array([[math.cos(yaw), -math.sin(yaw), 0], [math.sin(yaw), math.cos(yaw), 0], [0, 0, 1]])
P = []; info = {}; fps = sc.render.fps; gen = C.get('gen'); LOOP = ('walk', 'idle')
for name in order:
    c = clips[name]; dur = c.get('dur') or (c['r'][1] - c['r'][0]) / fps; loop = name in LOOP or c.get('loop'); n = int(min(c.get('max', 56), max(10, round(dur * 26)))); ph = [k / n if loop else k / (n - 1) for k in range(n)]
    if gen: F = [gen(name, t, base.copy()) for t in ph]
    else:
        setact(c); a, b = c['r'][0], c['r'][-1]
        ts = np.interp(ph, np.linspace(0, 1, len(c['at']) + (1 if loop else 0)), c['at'] + (c['at'][:1] if loop else [])) if c.get('at') else [a + (b - a) * t for t in ph]; F = [frame(t) for t in ts]
        if loop and c.get('drift'):  # take out the travel of the walk
            d = frame(b).mean(0) - F[0].mean(0); d[2] = 0; F = [v - d * k / n for k, v in enumerate(F)]
        if c.get('pin'):  # keep the body over the origin
            for k, v in enumerate(F): m = v.mean(0); m[2] = 0; F[k] = v - m
    if C.get('post'): F = [C['post'](name, t, v.astype(np.float64)) for t, v in zip(ph, F)]
    X = np.array(F); hit = 0.
    for k in range(len(F)):  # broken frames (a bone scaled to nothing)
        if not np.isfinite(F[k]).all(): F[k] = np.where(np.isfinite(F[k]), F[k], F[k - 1] if k else base); X[k] = F[k]
    if not loop and name not in ('hit', 'death'):  # the blow lands when the fast parts peak
        sp = np.percentile(np.linalg.norm(np.diff(X, axis=0), axis=2), 96, axis=1); sp = np.convolve(np.pad(sp, 1, 'edge'), [.25, .5, .25], 'valid'); q = np.linspace(0, 1, len(sp)); hit = c.get('hit') or round(float(min(.8, (np.where((q > .15) & (q < .8), sp, 0).argmax() + 1.5) / (n - 1))), 3)
    info[name] = [sum(x[1] for x in info.values()), n, round(dur, 3), hit]; P += F
P = np.array(P) @ R.T; W = P[:info['walk'][1]]
lo = np.percentile(W[..., 2].min(1), 50); top = np.median(W[..., 2].max(1)) if not C.get('top') else lo + C['top']
h = top - lo; cx = (W[..., 0].min() + W[..., 0].max()) / 2 if C.get('center', True) else 0; cy = (np.median(W[..., 1].min(1)) + np.median(W[..., 1].max(1))) / 2 if C.get('center', True) else 0
P = (P - [cx, cy, lo]) / h; P = np.stack([P[..., 0], P[..., 2], -P[..., 1]], -1)
asp = [float(np.median(np.ptp(P[:info['walk'][1], :, k], axis=1))) for k in (0, 2)]
# ---- skeleton
rest, bi, bw, M, err = ssdr.solve(P, C.get('bones') or (40 if C.get('tris', 0) > 2700 else 28)); nb = M.shape[1]
inv_ = np.zeros((len(rest), 3)); inv_[:] = np.stack([rest[:, 0], -rest[:, 2], rest[:, 1]], -1); J.vertices.foreach_set('co', inv_.astype(np.float32).ravel()); J.update()
q = np.empty(nl * 3, np.float32); J.corner_normals.foreach_get('vector', q); q = q.reshape(-1, 3); s = np.zeros((nv, 3)); np.add.at(s, inv, q); s /= np.maximum(1e-9, np.linalg.norm(s, axis=1, keepdims=True)); Nn = np.stack([s[:, 0], s[:, 2], -s[:, 1]], -1)
src = lv[first]; S = float(np.abs(rest).max()) * 1.0001; L_ = float(np.abs(M[..., :3]).max()) * 1.0001; T_ = float(np.abs(M[..., 3]).max()) * 1.0001
head = {'id': ID, 'nv': nv, 'ni': int(idx.size), 'nb': nb, 'nf': len(P), 'scale': S, 'ml': L_, 'mt': T_, 'clips': info, 'aspect': [round(x, 3) for x in asp]}
hb = json.dumps(head).encode(); hb += b' ' * (-(len(hb) + 4) % 4); uv16 = uvA[first].astype('<f4'); assert nv < 65536
mi = np.concatenate([M[..., :3] / L_, M[..., 3:] / T_], -1); parts = [uv16, np.round(rest[src] / S * 32767).astype('<i2'), np.round(np.clip(Nn, -1, 1) * 127).astype('i1'), idx.astype('<u2'), bi[src].astype('u1'), bw[src].astype('u1'), np.round(mi * 32767).astype('<i2')]
with open(f'{OUT}/{ID}.bin', 'wb') as fo:
    fo.write(struct.pack('<I', len(hb))); fo.write(hb)
    for p in parts: b = p.tobytes(); fo.write(b + b'\0' * (-len(b) % 4))
print('OK', ID, 'v', nv, 't', idx.shape[0], 'b', nb, 'f', len(P), 'err%', {k: round(v * 100, 2) for k, v in err.items()}, {k: v[1:] for k, v in info.items()}, 'KB', os.path.getsize(f'{OUT}/{ID}.bin') // 1024, 'uv', uv16.min().round(2), uv16.max().round(2))
