"""Turn a rigged glTF character into a VRM 0 avatar the game can load: T-pose from the bind pose, bones without rotation, helper
joints merged into the humanoid ones, one primitive per material, MToon materials, WebP textures, spring bones for hair and skirt.
usage: python3 -I tools/gltf2vrm.py <folder with scene.gltf> <avatar id> <out.vrm>   (then slim_vrm.py)"""
import json, os, re, struct, sys, io
import numpy as np
from PIL import Image
src, ID, out = sys.argv[1:]
F3 = [('Thumb', 'thumb'), ('Index', 'index'), ('Middle', 'mid'), ('Ring', 'ring'), ('Little', 'little')]; Q3 = ('Proximal', 'Intermediate', 'Distal')
SIDE = (('left', 'L', 'l'), ('right', 'R', 'r'))

def taila():
    H = {'hips': r'DEF-spine_', 'spine': r'DEF-spine\.001_', 'chest': r'DEF-spine\.002_', 'upperChest': r'DEF-spine\.003_', 'neck': r'DEF-spine\.004_', 'head': r'DEF-spine\.006_'}
    for s, S, _ in SIDE:
        for b, n in (('UpperLeg', 'thigh'), ('LowerLeg', 'shin'), ('Foot', 'foot'), ('Toes', 'toe'), ('Shoulder', 'shoulder'), ('UpperArm', 'upper_arm'), ('LowerArm', 'forearm'), ('Hand', 'hand')): H[s + b] = rf'DEF-{n}\.{S}_'
        for f, n in F3:
            for i, q in enumerate(Q3): H[s + f + q] = rf'DEF-{"thumb" if n == "thumb" else "f_" + {"mid": "middle", "little": "pinky"}.get(n, n)}\.0{i + 1}\.{S}_'
    return dict(bones=H, into=[(r'eye|mouth|nose|cheek|face-shape|hair|spine\.005', 'head'), (r'pelvis|skirt', 'hips')], pivot={'hips': (None, .95, -.02), 'spine': (None, 1.0, -.012)},
                spring=[(r'DEF-hair', dict(stiffiness=.9, gravityPower=.12, dragForce=.45, hitRadius=.02)), (r'DEF-skirt', dict(stiffiness=1.6, gravityPower=.05, dragForce=.5, hitRadius=.045))],
                chain=[(r'\.L_', r'\.L\.001_', r'\.L\.002_'), (r'\.R_', r'\.R\.001_', r'\.R\.002_'), (r'\.L\.003_', r'\.L\.004_', r'\.L\.005_'), (r'\.R\.003_', r'\.R\.004_', r'\.R\.005_'), ('_25', r'\.011_', r'\.002_'), (r'\.003_28', r'\.005_27', r'\.006_'), (r'\.007_', r'\.009_', r'\.010_')], ban={10: 'skirt'},
                drop=(7, 11), color={3: (1, 1, 1), 4: (1, 1, 1), 5: (.12, .08, .1)}, tex='em', size=1024, outline=.12, skin=1)
def sword(P):  # the sword on the back is part of the body mesh and would bend with it: these points stay straight
    a, b = np.array([-.165, 1.0]), np.array([.2, .38]); d = (b - a) / np.linalg.norm(b - a); q = P[:, :2] - a; t = q @ d; off = np.abs(q @ [d[1], -d[0]])
    return (off < .024) & (P[:, 2] < -.066) & (t > -.03) | (off < .042) & (t > -.05) & (t < .16) & (P[:, 2] < -.012)
def swordsman():
    H = {'hips': 'mixamorigHips_', 'spine': 'mixamorigSpine_', 'chest': 'mixamorigSpine1_', 'upperChest': 'mixamorigSpine2_', 'neck': 'mixamorigNeck_', 'head': 'mixamorigHead_'}
    for s, S in (('left', 'Left'), ('right', 'Right')):
        for b, n in (('UpperLeg', 'UpLeg'), ('LowerLeg', 'Leg'), ('Foot', 'Foot'), ('Toes', 'ToeBase'), ('Shoulder', 'Shoulder'), ('UpperArm', 'Arm'), ('LowerArm', 'ForeArm'), ('Hand', 'Hand')): H[s + b] = f'mixamorig{S}{n}_'
    return dict(bones=H, into=[], pivot={}, spring=[], drop=(), color={}, tex='base', size=2048, outline=.12, up=.35, stiff=(sword, 'mixamorigSpine2_'))
def rig(body, limb, fingers=None, **kw):  # body: bone -> name; limb: bone -> name with %s for the side; fingers: (finger, segment) -> name
    H = {b: re.escape(n) + r'(_|$)' for b, n in body.items()}
    for s, S in (('left', 'L'), ('right', 'R')):
        side = {'L': kw.get('sides', 'LR')[0], 'R': kw.get('sides', 'LR')[1]}[S] if isinstance(kw.get('sides', 'LR'), tuple) else S
        for b, n in limb.items(): H[s + b] = re.escape(n % side) + r'(_|$)'
        for f, n in F3 if fingers else ():
            for i, q in enumerate(Q3): H[s + f + q] = re.escape(fingers(n, i) % side) + r'(_|$)'
    kw.pop('sides', None); return dict(dict(bones=H, into=[], pivot={}, spring=[], drop=(), color={}, tex='base', size=1024, outline=.12), **kw)
LIMB = dict(UpperLeg='upper_leg.%s', LowerLeg='lower_leg.%s', Foot='foot.%s', Toes='toes.%s', Shoulder='shoulder.%s', UpperArm='upper_arm.%s', LowerArm='lower_arm.%s', Hand='hand.%s'); BODY = dict(hips='hips', spine='spine', chest='chest', neck='neck', head='head')
SEG = ('proximal', 'intermediate', 'distal'); FN = {'mid': 'middle'}
HAIR = dict(stiffiness=.9, gravityPower=.1, dragForce=.45, hitRadius=.02); SKIRT = dict(stiffiness=1.6, gravityPower=.05, dragForce=.5, hitRadius=.04); EAR = dict(stiffiness=2.5, gravityPower=0, dragForce=.4, hitRadius=.01); TAIL = dict(stiffiness=1.2, gravityPower=.03, dragForce=.4, hitRadius=.02)
miya = lambda: rig(BODY, LIMB, lambda n, i: f'{FN.get(n, n)}_{SEG[i]}.%s', tex='em', drop=(5, 6), into=[(r'_(5[4-9]|6[0-9])$', 'hips')], pivot={'hips': (None, .43, None)}, spring=[(r'Bone.*_[4-9]$', EAR), (r'_5[0-2]$', HAIR), (r'_(5[4-9]|6[0-9])$', SKIRT)])
meri = lambda: rig(BODY, LIMB, dropmesh=(0,), shell=True, outline=0, at={'shoulder.L_': (.03, 1.03, 0), 'shoulder.R_': (-.02, 1.03, 0)}, spring=[(r'head\.00[2-5]_\d+$', HAIR)])
roro = lambda: rig(BODY, LIMB, lambda n, i: f'{FN.get(n, n)}.{SEG[i]}.%s', drop=(1,), up=.25, outline=.16, spring=[(r'^ear', EAR), (r'^hair\.B', HAIR), (r'^tail', TAIL)])
seres = lambda: rig(dict(hips='Bip001 Pelvis', spine='Bip001 Spine', chest='Bip001 Spine1', neck='Bip001 Neck', head='Bip001 Head'), dict(UpperLeg='Bip001 %s Thigh', LowerLeg='Bip001 %s Calf', Foot='Bip001 %s Foot', Toes='Bip001 %s Toe0', Shoulder='Bip001 %s Clavicle', UpperArm='Bip001 %s UpperArm', LowerArm='Bip001 %s Forearm', Hand='Bip001 %s Hand'),
    lambda n, i: f'Bip001 %s Finger{[x for _, x in F3].index(n)}{i or ""}', dropmesh=(0,), cutout=(3,), up=.3, spring=[(r'Xtra|hair_[LR]', HAIR)])
jin = lambda: dict(swordsman(), drop=(0, 1), stiff=None, up=.25, size=1024)
pote = lambda: rig(dict(hips='CC_Base_Hip', spine='CC_Base_Spine01', chest='CC_Base_Spine02', neck='CC_Base_NeckTwist01', head='CC_Base_Head'), dict(UpperLeg='CC_Base_%s_ThighTwist01', LowerLeg='CC_Base_%s_CalfTwist01', Foot='CC_Base_%s_Foot', Toes='CC_Base_%s_ToeBase', Shoulder='CC_Base_%s_Clavicle', UpperArm='CC_Base_%s_UpperarmTwist01', LowerArm='CC_Base_%s_ForearmTwist01', Hand='CC_Base_%s_Hand'),
    zup=True, at={'CC_Base_NeckTwist01_': (0, 112, 8), 'CC_Base_Head_': (0, 122, 8)}, into=[(r'Waist', 'spine')] + [(rf'_{S}_{a}Twist02', s + b) for s, S, _ in SIDE for a, b in (('Thigh', 'UpperLeg'), ('Calf', 'LowerLeg'), ('Upperarm', 'UpperArm'), ('Forearm', 'LowerArm'))], force=True)
C = {'riri': taila, 'ren': swordsman, 'miya': miya, 'meri': meri, 'roro': roro, 'seres': seres, 'jin': jin, 'pote': pote}[ID]()

j = json.load(open(os.path.join(src, 'scene.gltf'))); raw = open(os.path.join(src, os.path.basename(j['buffers'][0]['uri'])), 'rb').read()
T = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; W = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def A(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; w = W[a['type']]; t = np.dtype(T[a['componentType']]); st = v.get('byteStride') or w * t.itemsize; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    ix = o + np.arange(a['count'])[:, None] * st + np.arange(w * t.itemsize); return np.frombuffer(raw, np.uint8)[ix].copy().view(t).reshape(-1, w)
def trs(t, q, s):
    x, y, z, w = np.array(q, float) / np.linalg.norm(q); M = np.eye(4)
    M[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(s); M[:3, 3] = t; return M

sk = j['skins'][0]; JN = sk['joints']; names = [j['nodes'][k]['name'].replace('mixamorig:', 'mixamorig') for k in JN]; pos = {k: i for i, k in enumerate(JN)}; ib = A(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); B = np.linalg.inv(ib)
over = {c: n for n, x in enumerate(j['nodes']) for c in x.get('children', [])}  # node -> its parent node
par = []
for k in JN:
    k = over.get(k, -1)
    while k >= 0 and k not in pos: k = over.get(k, -1)
    par.append(pos.get(k, -1))
YUP = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.]]) if C.get('zup') else np.eye(4); B = YUP @ B
for i, n in enumerate(names):  # joints that carry no vertices can come without a bind pose
    for r, p in C.get('at', {}).items():
        if n.startswith(r): B[i] = np.eye(4); B[i][:3, 3] = p
ib = np.linalg.inv(B); used = np.zeros(len(JN))
for m in j['meshes']:
    for p in m['primitives']:
        if 'JOINTS_0' in p['attributes']: np.add.at(used, A(p['attributes']['JOINTS_0']).astype(int), A(p['attributes']['WEIGHTS_0']).astype(float))
blank = {i for i in range(len(JN)) if not used[i] and np.allclose(B[i][:3, 3], 0) and names[i]}
find = lambda r: next((i for i, n in enumerate(names) if re.search(r, n)), None)
bone = {b: i for b, i in ((b, find(r)) for b, r in C['bones'].items()) if i is not None and i not in blank}; of = {i: b for b, i in bone.items()}
UP = {'spine': 'hips', 'chest': 'spine', 'upperChest': 'chest', 'neck': 'upperChest', 'head': 'neck'}
for s in ('left', 'right'):
    UP.update({s + 'UpperLeg': 'hips', s + 'LowerLeg': s + 'UpperLeg', s + 'Foot': s + 'LowerLeg', s + 'Toes': s + 'Foot', s + 'Shoulder': 'upperChest', s + 'UpperArm': s + 'Shoulder', s + 'LowerArm': s + 'UpperArm', s + 'Hand': s + 'LowerArm'})
    for f, _ in F3: UP.update({s + f + 'Proximal': s + 'Hand', s + f + 'Intermediate': s + f + 'Proximal', s + f + 'Distal': s + f + 'Intermediate'})
def up(b):  # nearest humanoid parent this model has
    b = UP.get(b)
    while b and b not in bone: b = UP[b]
    return b
print(ID, len(bone), 'humanoid bones, missing', [b for b in C['bones'] if b not in bone])
parent = {}  # joint -> joint, with the flat helper joints hung where they belong
for i, n in enumerate(names):
    p = bone[up(of[i])] if i in of and up(of[i]) else par[i] if i not in of else -1
    if i not in of:
        for r, b in C['into']:
            if re.search(r, n) and (C.get('force') or b == 'hips' or par[i] < 0 or par[par[i]] < 0) and not (b == 'hips' and par[i] >= 0 and re.search(r, names[par[i]])): p = bone[b]
    parent[i] = p
for ch in C.get('chain', []):
    q = [find('DEF-skirt' + x) for x in ch]; parent[q[1]], parent[q[2]] = q[0], q[1]
order = []; todo = list(parent)
while todo:
    for i in list(todo):
        if parent[i] < 0 or parent[i] in order: order.append(i); todo.remove(i)
# T-pose: straighten the arms, keep the rest of the bind pose
loc = {}
if 'loose' in C:
    an = next(a for a in j['animations'] if a['name'] == C['loose'][1]); val = {}
    for c in an['channels']: val.setdefault(c['target']['node'], {})[c['target']['path']] = A(an['samplers'][c['sampler']]['output'])[0]
    for i, k in enumerate(JN):
        if re.search(C['loose'][0], names[i]): n = {**j['nodes'][k], **val.get(k, {})}; loc[i] = trs(n.get('translation', (0, 0, 0)), n.get('rotation', (0, 0, 0, 1)), n.get('scale', (1, 1, 1)))
def turn(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
aim = {}
for s, x in (('left', 1.), ('right', -1.)):
    aim[s + 'UpperArm'] = (s + 'LowerArm', x); aim[s + 'LowerArm'] = (s + 'Hand', x); aim[s + 'Hand'] = (s + 'MiddleProximal', x)
    for f, _ in F3[1:]: aim[s + f + 'Proximal'] = (s + f + 'Intermediate', x); aim[s + f + 'Intermediate'] = (s + f + 'Distal', x)
G = {}
for i in order:
    p = parent[i]; g = G[p] @ loc[i] if i in loc and p >= 0 else G[p] @ ib[p] @ B[i] if p >= 0 else B[i].copy(); b = of.get(i)
    if b in aim and aim[b][0] in bone:
        c = bone[aim[b][0]]; d = (g @ ib[i] @ B[c])[:3, 3] - g[:3, 3]
        if np.linalg.norm(d) > 1e-6: g[:3, :3] = turn(d, np.array([aim[b][1], 0, 0])) @ g[:3, :3]
    G[i] = g
SM = np.stack([G[i] @ ib[i] for i in range(len(JN))])
spring = {i: k for k, (r, _) in enumerate(C['spring']) for i in range(len(JN)) if re.search(r, names[i])}
keep = [i for i in order if i in of or i in spring]; new = {i: n for n, i in enumerate(keep)}
def home(i):
    while i >= 0 and i not in new: i = parent[i]
    return new.get(i, 0)
cut = {i for i in range(len(JN)) if 'cut' in C and re.search(C['cut'], names[i])}; to = np.array([home(i) if i not in cut and (i in new or parent[i] >= 0) else 0 for i in range(len(JN))])

def world(k):
    M = np.eye(4)
    while k >= 0: n = j['nodes'][k]; M = (np.array(n['matrix'], float).reshape(4, 4).T if 'matrix' in n else trs(n.get('translation', (0, 0, 0)), n.get('rotation', (0, 0, 0, 1)), n.get('scale', (1, 1, 1)))) @ M; k = over.get(k, -1)
    return M
prims = {}
for mi, m in enumerate(j['meshes']):
    for p in m['primitives']:
        if p['material'] in C['drop'] or mi in C.get('dropmesh', ()): continue
        a = p['attributes']; P, N, U, ix = A(a['POSITION']).astype(float), A(a['NORMAL']).astype(float), A(a['TEXCOORD_0']), A(p['indices']).reshape(-1, 3).astype(int)
        if 'JOINTS_0' in a: Jx, Wt = A(a['JOINTS_0']).astype(int), A(a['WEIGHTS_0']).astype(float); M = YUP
        else:  # a loose part that hangs on a joint (eyes): as if skinned to it
            at = node = next(i for i, n in enumerate(j['nodes']) if n.get('mesh') == mi)
            while at not in pos or pos[at] in blank and par[pos[at]] >= 0: at = over[at]
            M = B[pos[at]] @ np.linalg.inv(world(at)) @ world(node); Jx, Wt = np.zeros((len(P), 4), int), np.zeros((len(P), 4)); Jx[:, 0] = pos[at]; Wt[:, 0] = 1
        P = P @ M[:3, :3].T + M[:3, 3]; N = N @ np.linalg.inv(M[:3, :3])
        if p['material'] in C.get('ban', {}): Wt[np.isin(Jx, [i for i, n in enumerate(names) if re.search(C['ban'][p['material']], n)])] = 0
        if C.get('stiff'): q = C['stiff'][0](P); Jx[q], Wt[q] = [find(C['stiff'][1]), 0, 0, 0], [1, 0, 0, 0]
        Wt /= Wt.sum(1, keepdims=True); M = np.einsum('vj,vjab->vab', Wt, SM[Jx]); P2 = np.einsum('vab,vb->va', M[:, :3, :3], P) + M[:, :3, 3]; N2 = np.einsum('vab,vb->va', M[:, :3, :3], N); N2 /= np.maximum(1e-9, np.linalg.norm(N2, axis=1, keepdims=True))
        if cut: bad = np.isin(Jx[np.arange(len(Jx)), Wt.argmax(1)], list(cut)); ix = ix[~bad[ix].any(1)]
        full = np.zeros((len(P), len(keep))); np.add.at(full, (np.arange(len(P))[:, None], to[Jx]), Wt); top = np.argsort(-full, 1)[:, :4]; w = np.take_along_axis(full, top, 1); w /= w.sum(1, keepdims=True); top[w == 0] = 0
        used, inv = np.unique(ix, return_inverse=True); q = prims.setdefault(p['material'], [[], [], [], [], [], [], 0])
        for L, x in zip(q, (P2[used], N2[used], U[used], top[used], w[used], inv.reshape(-1, 3) + q[6])): L.append(x)
        q[6] += len(used)
allp = np.concatenate([np.concatenate(q[0]) for q in prims.values()]); body = allp if 'loose' not in C else np.concatenate(prims[0][0]); hx = G[bone['hips']][0, 3]; lo = allp[:, 1].min(); k = 1.6 / (body[:, 1].max() - lo)
fix = lambda p: (p - [hx, lo, 0]) * k * [-1, 1, -1]  # VRM 0 looks along -Z
piv = {i: G[i][:3, 3].copy() for i in keep}
for b, v in C['pivot'].items():
    for a in range(3):
        if v[a] is not None: piv[bone[b]][a] = v[a]
piv = {i: fix(p) for i, p in piv.items()}

buf, views, accs = bytearray(), [], []
def view(d, **x): buf.extend(b'\0' * (-len(buf) % 4)); views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(d), **x}); buf.extend(d); return len(views) - 1
def acc(x, t, c, target=None, **kw): accs.append({'bufferView': view(x.tobytes(), **({'target': target} if target else {})), 'componentType': c, 'count': len(x), 'type': t, **kw}); return len(accs) - 1
nodes = [{'name': 'Armature', 'children': []}] + [{'name': (of.get(i) or names[i]).replace('.', '_').replace(':', '_')} for i in keep]
for i in keep:
    p = parent[i]
    while p >= 0 and p not in new: p = parent[p]
    a = 1 + new[p] if p >= 0 else 0; nodes[a].setdefault('children', []).append(1 + new[i]); nodes[1 + new[i]]['translation'] = [float(x) for x in piv[i] - (piv[p] if p >= 0 else 0)]
inv = np.tile(np.eye(4), (len(keep), 1, 1))
for i in keep: inv[new[i], :3, 3] = -piv[i]

image = {}; images, textures, mats, props = [], [], [], []
def tex(im): images.append({'bufferView': view(im), 'mimeType': 'image/webp'}); textures.append({'source': len(images) - 1, 'sampler': 0}); return len(textures) - 1
def load(t): return Image.open(os.path.join(src, 'textures', os.path.basename(j['images'][j['textures'][t['index']]['source']]['uri'])))
gltf_prims = []
for mi, q in prims.items():
    m = j['materials'][mi]; pb = m.get('pbrMetallicRoughness', {})
    flat = m.get('extensions', {}).get('KHR_materials_pbrSpecularGlossiness', {}).get('diffuseFactor'); cut_ = mi in C.get('cutout', ())
    if flat and mi not in C['color']: C['color'][mi] = [max(0, 1.055 * c ** (1 / 2.4) - .055) ** (1 - C.get('up', 0)) for c in flat[:3]]
    if mi in C['color']: im = Image.new('RGB', (16, 16), tuple(int(255 * c) for c in C['color'][mi]))
    else:
        im = load(m['emissiveTexture'] if C['tex'] == 'em' else pb['baseColorTexture']); alpha = im.convert('RGBA').getchannel('A') if cut_ else None; im = im.convert('RGB')
        if C.get('skin') == mi:  # the painted shade on the skin is grey: make it a warm one (stockings are darker and stay)
            x = np.asarray(im, float) / 255; g = (x @ [.3, .59, .11])[..., None]; w = ((g - .28) / .14).clip(0, 1); x = x + (np.array([.92, .73, .68]) + (g - .45).clip(0, .45) / .45 * np.array([.08, .16, .17]) - x) * w * w * (3 - 2 * w)
            im = Image.fromarray((x.clip(0, 1) * 255).astype(np.uint8))
        if C.get('up'):  # painted dark: lift it towards the pale look of the others
            x = np.asarray(im, float) / 255; x = x ** (1 - C['up'] * .5); g = x @ [.3, .59, .11]; x = g[..., None] + (x - g[..., None]) * C.get('rich', 1)
            if 'emissiveTexture' in m: x = np.maximum(x, np.asarray(load(m['emissiveTexture']).convert('RGB').resize(im.size), float) / 255)
            im = Image.fromarray((x.clip(0, 1) * 255).astype(np.uint8))
        if cut_: im.putalpha(alpha)
        im.thumbnail((C['size'],) * 2, Image.LANCZOS)
    o = io.BytesIO(); im.save(o, 'WEBP', quality=88, method=6); t = tex(o.getvalue()); name = m['name'].split('cyberdemon')[-1]
    mats.append({'name': name, 'doubleSided': bool(m.get('doubleSided')), 'extensions': {'KHR_materials_unlit': {}}, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'baseColorTexture': {'index': t}, 'metallicFactor': 0, 'roughnessFactor': .9}})
    line = C['outline'] if (mi not in C['color'] or flat) and not cut_ else 0
    if cut_: mats[-1].update(alphaMode='MASK', alphaCutoff=.5)
    props.append({'name': name, 'shader': 'VRM/MToon', 'renderQueue': 2450 if cut_ else 2000, 'keywordMap': {**({'_ALPHATEST_ON': True} if cut_ else {}), **({'MTOON_OUTLINE_COLOR_FIXED': True, 'MTOON_OUTLINE_WIDTH_WORLD': True} if line else {})}, 'tagMap': {'RenderType': 'TransparentCutout' if cut_ else 'Opaque'}, 'textureProperties': {'_MainTex': t, '_ShadeTexture': t},
                  'floatProperties': {'_BlendMode': 1 if cut_ else 0, '_BumpScale': 1, '_CullMode': 0 if m.get('doubleSided') and not C.get('shell') else 2, '_Cutoff': .5, '_DstBlend': 0, '_IndirectLightIntensity': .1, '_LightColorAttenuation': 0, '_MToonVersion': 39, '_OutlineColorMode': 0, '_OutlineCullMode': 1, '_OutlineLightingMix': 1, '_OutlineScaledMaxDistance': 1, '_OutlineWidth': line, '_OutlineWidthMode': 1 if line else 0, '_ReceiveShadowRate': 1, '_RimFresnelPower': 5, '_RimLift': 0, '_RimLightingMix': 1, '_ShadeShift': 0, '_ShadeToony': .9, '_ShadingGradeRate': 1, '_SrcBlend': 1, '_ZWrite': 1},
                  'vectorProperties': {'_Color': [1, 1, 1, 1], '_ShadeColor': [1, .95, .96, 1], '_EmissionColor': [0, 0, 0, 1], '_MainTex': [0, 0, 1, 1], '_ShadeTexture': [0, 0, 1, 1], '_OutlineColor': [.13, .12, .2, 1], '_RimColor': [0, 0, 0, 1]}})
    P = fix(np.concatenate(q[0])).astype(np.float32); N = (np.concatenate(q[1]) * [-1, 1, -1]).astype(np.float32); I = np.concatenate(q[5]).reshape(-1).astype(np.uint32)
    gltf_prims.append({'mode': 4, 'material': len(mats) - 1, 'indices': acc(I, 'SCALAR', 5125, 34963), 'attributes': {'POSITION': acc(P, 'VEC3', 5126, 34962, min=P.min(0).tolist(), max=P.max(0).tolist()), 'NORMAL': acc(N, 'VEC3', 5126, 34962), 'TEXCOORD_0': acc(np.concatenate(q[2]).astype(np.float32), 'VEC2', 5126, 34962), 'JOINTS_0': acc(np.concatenate(q[3]).astype(np.uint16), 'VEC4', 5123, 34962), 'WEIGHTS_0': acc(np.concatenate(q[4]).astype(np.float32), 'VEC4', 5126, 34962)}})
nodes.append({'name': 'Body', 'mesh': 0, 'skin': 0}); N1 = lambda b: 1 + new[bone[b]]
ball = lambda b, *l: {'node': N1(b), 'colliders': [{'offset': {'x': 0, 'y': y, 'z': z}, 'radius': r} for y, z, r in l]}  # Unity axes: +z is the front
col = [ball('head', (.1, 0, .1)), ball('upperChest' if 'upperChest' in bone else 'chest', (0, 0, .1), (.08, 0, .09)), ball('spine', (0, 0, .1))] + [ball(s + 'UpperLeg', (-.02, -.02, .1), (-.07, -.02, .1), (-.12, -.02, .1), (-.17, -.015, .095), (-.22, -.01, .09), (-.27, -.01, .085)) for s in ('left', 'right')] if C['spring'] else []
groups = [{'comment': '', **o, 'gravityDir': {'x': 0, 'y': -1, 'z': 0}, 'center': -1, 'colliderGroups': list(range(len(col))), 'bones': [1 + new[i] for i in keep if spring.get(i) == n and parent[i] not in spring]} for n, (_, o) in enumerate(C['spring'])]
vrm = {'exporterVersion': 'gltf2vrm', 'specVersion': '0.0', 'meta': {'title': ID, 'version': '1', 'author': j['asset'].get('extras', {}).get('author', ''), 'allowedUserName': 'Everyone', 'violentUssageName': 'Allow', 'sexualUssageName': 'Disallow', 'commercialUssageName': 'Allow', 'licenseName': 'CC_BY', 'otherLicenseUrl': j['asset'].get('extras', {}).get('source', '')},
       'humanoid': {'humanBones': [{'bone': b, 'node': N1(b), 'useDefaultValues': True} for b in bone], 'armStretch': .05, 'legStretch': .05, 'upperArmTwist': .5, 'lowerArmTwist': .5, 'upperLegTwist': .5, 'lowerLegTwist': .5, 'feetSpacing': 0, 'hasTranslationDoF': False},
       'firstPerson': {'firstPersonBone': N1('head'), 'firstPersonBoneOffset': {'x': 0, 'y': .06, 'z': 0}, 'lookAtTypeName': 'Bone'}, 'blendShapeMaster': {'blendShapeGroups': []}, 'secondaryAnimation': {'boneGroups': groups, 'colliderGroups': col}, 'materialProperties': props}
g = {'asset': {'version': '2.0', 'generator': 'gltf2vrm', 'extras': j['asset'].get('extras', {})}, 'extensionsUsed': ['KHR_materials_unlit', 'VRM'], 'extensions': {'VRM': vrm}, 'scene': 0, 'scenes': [{'nodes': [0, len(nodes) - 1]}], 'nodes': nodes, 'meshes': [{'name': 'Body', 'primitives': gltf_prims}],
     'skins': [{'joints': list(range(1, 1 + len(keep))), 'skeleton': 1, 'inverseBindMatrices': acc(inv.transpose(0, 2, 1).astype(np.float32).reshape(-1, 16), 'MAT4', 5126)}], 'materials': mats, 'textures': textures, 'images': images, 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]}
buf.extend(b'\0' * (-len(buf) % 4)); g.update(accessors=accs, bufferViews=views, buffers=[{'byteLength': len(buf)}])
s = json.dumps(g, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
open(out, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(buf)) + struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(buf), 0x004E4942) + buf)
print(ID, 'joints', len(keep), 'tris', sum(p['count'] for p in (accs[q['indices']] for q in gltf_prims)) // 3, 'materials', len(mats), 'KB', os.path.getsize(out) // 1024)
