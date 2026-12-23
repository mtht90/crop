"""Skeletons for models that come without usable motion.

Joints are either read off a front view (px in a 480 px cell, see configs2.py) or taken from the model's own armature. Vertices
follow the joints by distance measured *through the body* (voxel geodesic) or by the original vertex groups. Humanoids are then
driven by the CC0 clips the heroes use (public/assets/anim, VRM normalised bones); dragon and crab are keyed by hand below.
Blender axes: x = the model's left, y = back, z = up; everything here is in model heights (z 0..1).
"""
import json, math, os, re
import numpy as np

ANIM = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'anim')
B = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0.]])  # VRM 0 (faces -z, y up) -> Blender (faces -y, z up)
CHAIN = [('Hips', None), ('Spine', 'Hips'), ('Chest', 'Spine'), ('UpperChest', 'Chest'), ('Neck', 'UpperChest'), ('Head', 'Neck')]
for s in 'LR': CHAIN += [(s + '_Shoulder', 'UpperChest'), (s + '_UpperArm', s + '_Shoulder'), (s + '_LowerArm', s + '_UpperArm'), (s + '_Hand', s + '_LowerArm'), (s + '_UpperLeg', 'Hips'), (s + '_LowerLeg', s + '_UpperLeg'), (s + '_Foot', s + '_LowerLeg')]
DRIVE = {'hips': 'Hips', 'spine': 'Chest', 'chest': 'UpperChest', 'head': 'Head'}
for s in 'LR': DRIVE.update({s + 'arm': s + '_UpperArm', s + 'fore': s + '_LowerArm', s + 'hand': s + '_Hand', s + 'thigh': s + '_UpperLeg', s + 'shin': s + '_LowerLeg', s + 'foot': s + '_Foot'})
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'head': 'chest'}
for s in 'LR': PARENT.update({s + 'arm': 'chest', s + 'fore': s + 'arm', s + 'hand': s + 'fore', s + 'thigh': 'hips', s + 'shin': s + 'thigh', s + 'foot': s + 'shin'})

def qmat(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def rot(axis, a):
    a = math.radians(a); k = np.array({'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[axis], float) if isinstance(axis, str) else np.asarray(axis, float); K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
def arc(a, b):
    """shortest rotation taking direction a to b"""
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); c = np.cross(a, b); s = np.linalg.norm(c)
    return np.eye(3) if s < 1e-6 else rot(c / s, math.degrees(math.atan2(s, a @ b)))
def part(R, k):
    """fraction k of a rotation"""
    a = math.acos(max(-1, min(1, (np.trace(R) - 1) / 2)))
    if a < 1e-5: return np.eye(3)
    ax = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * math.sin(a)) if a < 3.1 else np.array([1, 0, 0]); return rot(ax, math.degrees(a) * k)

class Clip:
    def __init__(s, *names):
        s.tr = {}; J = {c['name']: c for f in ('moves.json', 'vrm_e_clips.json') for c in json.load(open(os.path.join(ANIM, f)))}
        for n in names:  # later names win
                    c = J[n]; s.dur = c['duration']
                    for t in c['tracks']: s.tr[t['name'].split('Bip_')[-1].replace('C_', '', 1)] = (np.array(t['times']), np.array(t['values']).reshape(len(t['times']), -1))
        assert s.tr, names
    def at(s, key, t):
        if key not in s.tr: return None
        T, V = s.tr[key]; i = int(np.clip(np.searchsorted(T, t) - 1, 0, max(0, len(T) - 2))); j = min(i + 1, len(T) - 1); k = 0 if j == i else np.clip((t - T[i]) / (T[j] - T[i]), 0, 1); a, b = V[i], V[j]
        if len(a) == 4 and a @ b < 0: b = -b
        return a + (b - a) * k
    def world(s, t):
        W = {}
        for n, p in CHAIN:
            q = s.at(n + '.quaternion', t); r = np.eye(3) if q is None else qmat(q); W[n] = r if p is None else W[p] @ r
        h = s.at('Hips.position', t); h = np.zeros(3) if h is None else h; return {n: B @ r @ B.T for n, r in W.items()}, B @ h
def smooth(x): x = min(1, max(0, x)); return x * x * (3 - 2 * x)
def swing(t): return -smooth(t / .35) if t < .35 else -1 + 2 * smooth((t - .35) / .2) if t < .55 else 1 - smooth((t - .6) / .4)

# ------------------------------------------------------------------ joints
def from_px(px, top=22, bot=458, cx=240, front=None, depth=None, V=None, sym=True):
    """px: {'hips':(x,y),...,'sho':..,'elb','wri','tip','hip','knee','ank','toe'} of the model's right side (left in the picture); 'L':{...} when it is not symmetric"""
    H = bot - top; f = front or {}; J = {}
    def d(n, x, z):
        if n in f: return -f[n]
        near = V[(np.abs(V[:, 0] - x) < .035) & (np.abs(V[:, 2] - z) < .035)]
        if depth is not None: near = near[near[:, 1] < depth]
        return float((np.percentile(near[:, 1], 4) + np.percentile(near[:, 1], 96)) / 2) if len(near) else 0.
    def put(k, n, p):
        x, z = (p[0] - cx) / H, (bot - p[1]) / H; J[k] = np.array([x, d(n, x, z), z])
    for n in ('hips', 'chest', 'neck', 'top'):
        if n in px: put(n, n, px[n])
    for s in 'RL':
        q = px if s == 'R' else px.get('L') or {k: (2 * px.get('mid', cx) - v[0], v[1]) for k, v in px.items() if k in ('sho', 'elb', 'wri', 'tip', 'hip', 'knee', 'ank', 'toe')}
        for n in ('sho', 'elb', 'wri', 'tip', 'hip', 'knee', 'ank', 'toe'): put(s + n, n, q[n])
    if 'top' not in J: J['top'] = J['neck'] + [0, 0, .9 * (1 - J['neck'][2])]
    return J

NAMES = [('hips', r'hips?|pelvis'), ('spine', r'waist|spine|spine0?1'), ('chest', r'spine0?2'), ('neck', r'neck|necktwist0?1'), ('top', r'head')]
for s, w in (('L', 'l|left'), ('R', 'r|right')): NAMES += [(s + k, rf'(?:{w})[ _]?(?:{r})') for k, r in (('sho', 'upperarm|arm'), ('elb', 'forearm'), ('wri', 'hand'), ('hip', 'thigh|upleg'), ('knee', 'calf|leg'), ('ank', 'foot'), ('toe', 'toe0|toebase'))]
OWNER = {'hips': 'hips', 'spine': 'spine', 'chest': 'chest', 'neck': 'chest', 'top': 'head'}
for s in 'LR': OWNER.update({s + 'sho': s + 'arm', s + 'elb': s + 'fore', s + 'wri': s + 'hand', s + 'hip': s + 'thigh', s + 'knee': s + 'shin', s + 'ank': s + 'foot', s + 'toe': s + 'foot'})
def plain(n): return re.sub(r'(_scaleCompensation)?$', '', re.sub(r'_\d+(_\d+)?(_scaleCompensation)?$', '', re.sub(r'^(mixamorig:|Bip001 |CC_Base_)', '', n)))
def from_armature(a, extra=None, ren=None):
    """joints + which of our bones every original bone belongs to"""
    J = {}; own = {}
    for b in a.data.bones:
        n = plain(b.name)
        for r, c in (ren or {}).items(): n = re.sub(r, c, n)
        k = next((c for c, r in NAMES if re.fullmatch(r, n, re.I)), None)
        for r, c in (extra or {}).items():
            if re.search(r, b.name): own[b.name] = c; k = None; break
        else: own[b.name] = OWNER[k] if k else own.get(b.parent.name if b.parent else None, 'hips')
        if k and k not in J: J[k] = np.array(a.matrix_world @ a.pose.bones[b.name].head)
    J['top'] = J['top'] + (J['top'] - J['neck']) * .8
    for s in 'LR':
        J[s + 'tip'] = J[s + 'wri'] + (J[s + 'wri'] - J[s + 'elb']) * .45
        if s + 'toe' not in J: J[s + 'toe'] = J[s + 'ank'] + [0, -.08, -.03]
    return J, own
def bones(J):
    m = J.get('spine', J['hips'] * .55 + J['chest'] * .45); S = {'hips': (J['hips'], m), 'spine': (m, J['chest']), 'chest': (J['chest'], J['neck']), 'head': (J['neck'], J['top'])}
    for s in 'LR': S.update({s + 'arm': (J[s + 'sho'], J[s + 'elb']), s + 'fore': (J[s + 'elb'], J[s + 'wri']), s + 'hand': (J[s + 'wri'], J[s + 'tip']), s + 'thigh': (J[s + 'hip'], J[s + 'knee']), s + 'shin': (J[s + 'knee'], J[s + 'ank']), s + 'foot': (J[s + 'ank'], J[s + 'toe'])})
    return S

# ------------------------------------------------------------------ weights
def geodesic(V, F, segs, extra_seeds=None, res=100, power=5.0):
    from scipy import ndimage, sparse
    from scipy.sparse.csgraph import dijkstra
    from scipy.spatial import cKDTree
    h = 1 / res; lo = V.min(0) - 2 * h; T = V[F]; e = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) / 2; rng = np.random.default_rng(1)
    n = np.maximum(3, (e / (h * h) * 7).astype(int)); ti = np.repeat(np.arange(len(F)), n); r = rng.random((len(ti), 2)); fl = r.sum(1) > 1; r[fl] = 1 - r[fl]; P = T[ti, 0] + r[:, :1] * (T[ti, 1] - T[ti, 0]) + r[:, 1:] * (T[ti, 2] - T[ti, 0]); P = np.concatenate([P, V])
    I = np.floor((P - lo) / h).astype(int); G = np.zeros(I.max(0) + 3, bool); G[tuple(I.T)] = True; G = ndimage.binary_fill_holes(G)
    ids = -np.ones(G.shape, int); X = np.argwhere(G); ids[tuple(X.T)] = np.arange(len(X)); C = (X + .5) * h + lo; ii = []; jj = []; dd = []
    for o in [(a, b, c) for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1) if (a, b, c) > (0, 0, 0)]:
        q = X + o; ok = ((q >= 0) & (q < G.shape)).all(1); k = np.full(len(X), -1); k[ok] = ids[tuple(q[ok].T)]; m = k >= 0; ii.append(np.nonzero(m)[0]); jj.append(k[m]); dd.append(np.full(m.sum(), h * math.sqrt(sum(v * v for v in o))))
    A = sparse.coo_matrix((np.concatenate(dd), (np.concatenate(ii), np.concatenate(jj))), shape=(len(X),) * 2).tocsr(); kd = cKDTree(C); vi = kd.query(V)[1]; D = []
    for b, (p, q) in segs.items():
        S = p + (q - p) * np.linspace(.08, .92, max(4, int(np.linalg.norm(q - p) / h * 1.2)))[:, None]; dist, near = kd.query(S); near = near[dist < max(.03, dist.min() * 1.3)]
        g = dijkstra(A, directed=False, indices=np.unique(near), min_only=True)[vi]
        t = np.clip(((V - p) @ (q - p)) / max(1e-9, (q - p) @ (q - p)), 0, 1); eu = np.linalg.norm(V - (p + t[:, None] * (q - p)), axis=1); D.append(np.where(np.isfinite(g), np.maximum(g, eu), eu + .6))
    D = np.array(D).T; w = 1 / (D + .012) ** power; w[D > D.min(1, keepdims=True) * 3.2 + .02] = 0; return w / w.sum(1, keepdims=True)
def relax(w, F, n=3):
    from scipy import sparse
    N = len(w); e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); A = sparse.coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(N, N)).tocsr(); A.data[:] = 1; d = np.maximum(1, np.asarray(A.sum(1)).ravel())
    for _ in range(n): w = .5 * w + .5 * (A @ w) / d[:, None]
    return w / w.sum(1, keepdims=True)

# ------------------------------------------------------------------ skinning
def order(par):
    o = []
    while len(o) < len(par): o += [b for b in par if b not in o and (par[b] is None or par[b] in o)]
    return o
class Skin:
    def __init__(s, V, segs, par, w): s.V = V; s.seg = segs; s.par = par; s.w = w; s.names = list(segs); s.order = order(par)
    def pose(s, Q, root=np.zeros(3)):
        pos = {}
        for b in s.order: p = s.par[b]; h = s.seg[b][0]; pos[b] = h + root if p is None else pos[p] + Q[p] @ (h - s.seg[p][0])
        out = np.zeros_like(s.V)
        for i, b in enumerate(s.names): out += s.w[:, i:i + 1] * ((s.V - s.seg[b][0]) @ Q[b].T + pos[b])
        return out

def make(R, base, F, objs, D):
    """returns gen(clip name, phase 0..1, _) -> vertices"""
    lo = base.min(0); hi = base.max(0); H = hi[2] - lo[2]; c = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]); V = (base - c) / H; own = None
    if R.get('arm'):
        a = [o for o in D if o.type == 'ARMATURE'][0]; J, own = from_armature(a, R.get('own'), R.get('ren')) if R['kind'] == 'human' else R['joints'](a); J = {k: (v - c) / H for k, v in J.items()}
    elif R.get('px'): J = from_px(R['px'], V=V, **R.get('fit', {}))
    turn = None
    if R.get('square'):  # the source pose is turned: bring the hips square to the front, undo the twist of the chest later
        ang = lambda a, b: math.degrees(math.atan2((J[a] - J[b])[1], (J[a] - J[b])[0])); hy, sy = ang('Lhip', 'Rhip'), ang('Lsho', 'Rsho'); print('TURN hips', round(hy), 'shoulders', round(sy)); M0 = rot('z', -hy); V = V @ M0.T; J = {k: M0 @ v for k, v in J.items()}; turn = hy - sy
    segs = bones(J) if R['kind'] == 'human' else R['bones'](J) if callable(R.get('bones')) else {k: (np.array(v[1], float), np.array(v[2], float)) for k, v in R['bones'].items()}
    par = dict(PARENT) if R['kind'] == 'human' else R.get('parent') or {k: v[0] for k, v in R['bones'].items()}
    if R.get('tail'):  # humanoid with a tail
        pts = [np.array(p, float) for p in R['tail']]
        for i in range(len(pts) - 1): segs[f'tail{i}'] = (pts[i], pts[i + 1]); par[f'tail{i}'] = 'hips' if i == 0 else f'tail{i - 1}'
    names = list(segs)
    if R.get('parts'):  # a model in stiff pieces: every object belongs to one bone
        w = np.zeros((len(V), len(names))); off = 0
        for o in objs: b = next(b for r, b in R['parts'].items() if re.match(r, o.name)); w[off:off + len(o.data.vertices), names.index(b)] = 1; off += len(o.data.vertices)
    elif own and not R.get('geo'):
        w = np.zeros((len(V), len(names))); off = 0
        for o in objs:
            g = [names.index(own[x.name]) if x.name in own and own[x.name] in names else 0 for x in o.vertex_groups]
            for v in o.data.vertices:
                for q in v.groups: w[off + v.index, g[q.group]] += q.weight
            off += len(o.data.vertices)
        s = w.sum(1); w[s < 1e-6, 0] = 1; w /= w.sum(1, keepdims=True)
        for r, b in (R.get('stick') or {}).items():
            off = 0
            for o in objs:
                if re.search(r, o.name): w[off:off + len(o.data.vertices)] = 0; w[off:off + len(o.data.vertices), names.index(b)] = 1
                off += len(o.data.vertices)
        if R.get('tail'):  # the original rig has no tail: hand its vertices from the hips to our chain
            g = geodesic(V, F, segs); ti = [i for i, n in enumerate(names) if n.startswith('tail')]; k = g[:, ti].sum(1, keepdims=True); w = w * (1 - k); w[:, ti] += g[:, ti]
    else:
        w = geodesic(V, F, segs, power=R.get('power', 5)); w = relax(w, F)
        for test, b in R.get('fix', []): m = test(V); w[m] = 0; w[m, names.index(b)] = 1
    cape = R['cape'](V) if R.get('cape') else np.zeros(len(V), bool)
    if cape.any():
        z0 = R.get('capez', .72); segs['cape'] = (np.array([0, V[cape, 1].mean(), z0]), np.array([0, V[cape, 1].mean(), .05])); par['cape'] = 'chest'; names.append('cape'); k = np.clip((z0 - V[:, 2]) / .2, 0, 1)[:, None]; cw = np.zeros((len(V), len(names))); cw[:, names.index('chest')] = 1 - k[:, 0]; cw[:, -1] = k[:, 0]; w = np.c_[w, np.zeros(len(V))]; w[cape] = cw[cape]
    print('RIG', {k: v[0].round(2).tolist() for k, v in segs.items()}, 'weights', dict(zip(names, w.sum(0).round(0).tolist())))
    sk = Skin(V, segs, par, w); feet = ~cape
    def ground(p, k=1.0, body=None): z = p[feet if body is None else body, 2].min(); p[:, 2] -= z * k; return p
    if R['kind'] != 'human':
        def gen(name, t, _): Q, root, g = R['pose'](name, t, sk); return ground(sk.pose(Q, np.array(root, float)), g) * H + c
        return gen
    T = {'Larm': (1, 0, 0), 'Lfore': (1, 0, 0), 'Rarm': (-1, 0, 0), 'Rfore': (-1, 0, 0), 'Lthigh': (0, 0, -1), 'Rthigh': (0, 0, -1), 'Lshin': (0, 0, -1), 'Rshin': (0, 0, -1)}
    A = {b: arc(segs[b][1] - segs[b][0], np.array(v, float)) if b in T else np.eye(3) for b, v in ((b, T.get(b)) for b in DRIVE)}
    if turn is not None: A['chest'] = rot('z', turn); A['spine'] = rot('z', turn / 2); A['head'] = rot('z', turn * R.get('headturn', .5))
    for s_ in 'LR': A[s_ + 'hand'] = A[s_ + 'fore']; A[s_ + 'thigh'] = part(A[s_ + 'thigh'], R.get('legs', .5)); A[s_ + 'shin'] = part(A[s_ + 'shin'], R.get('legs', .5))
    clips = {k: (Clip(*([v[0]] if isinstance(v[0], str) else v[0])), v[1], v[2]) for k, v in R['clips'].items()}
    leg = segs['hips'][0][2]; amp = {'walk': R.get('amp', .85), 'idle': .8, 'hit': 1.1, 'death': 1}; spread = R.get('spread', 0); lean = R.get('lean', 0)
    def gen(name, t, _):
        C, a, b = clips[name]; W, hp = C.world((a + (b - a) * t) * C.dur); k = amp.get(name, R.get('aamp', .9)); q = {}; dead = name == 'death'
        for bn, src in DRIVE.items():
            M = W[src] @ A[bn]; kk = k * (1 if dead else R.get('body', .8) if bn in ('hips', 'spine', 'chest', 'head') else 1); q[bn] = part(M, kk)
            if spread and bn[1:] in ('arm', 'fore', 'hand'): q[bn] = rot('y', -spread if bn[0] == 'L' else spread) @ q[bn]
        q['head'] = part(q['head'], 1 if dead else .6)
        for i in range(12):
            if f'tail{i}' in par: q[f'tail{i}'] = part(q['hips'], .5) @ rot('z', (5 + 5 * i) * math.sin(2 * math.pi * t - i * .7)) @ rot('x', 3 * math.sin(2 * math.pi * t * (2 if name == 'walk' else 1) - i))
        if 'cape' in par: q['cape'] = part(q['chest'], .35) @ rot('x', (-15 - 7 * math.sin(4 * math.pi * t)) if name == 'walk' else -4 - 3 * math.sin(2 * math.pi * t) if name in ('idle', 'death') else -8 - 14 * abs(swing(t)))
        d = np.zeros(3) if name in ('walk', 'idle', 'hit') else np.array([0, hp[1] * leg / .78 * .6, 0])
        p = sk.pose(q, d)
        if lean: p[:, 1] -= p[:, 2] * math.tan(math.radians(lean))
        if name == 'death' and cape.any(): p[cape, 2] = np.maximum(p[cape, 2], p[feet, 2].min())
        return ground(p, .85 if name == 'walk' else 1) * H + c
    return gen

# ------------------------------------------------------------------ hand-keyed creatures
def beat(t, up=.4, down=.16, hold=.12):
    """0 -> wind up 1 (slows into the pose) -> strike -> 0: returns (up, down)"""
    if t < up: return 1 - (1 - t / up) ** 2.2, 0
    if t < up + down: k = (t - up) / down; return max(0, 1 - 1.6 * k), smooth(k)
    if t < up + down + hold: return 0, 1
    return 0, 1 - smooth((t - up - down - hold) / (1 - up - down - hold))
def dragon_pose(name, t, sk):
    a = 2 * math.pi * t; q = {b: np.eye(3) for b in sk.par}; S = math.sin; SD = (('L', 1), ('R', -1))
    if name in ('walk', 'idle'):
        k = 1 if name == 'walk' else 0
        for s, g in SD:
            o = 0 if s == 'L' else math.pi; f = S(a + o) * k; up = max(0, math.cos(a + o)) * k; q[s + 'thigh'] = rot('x', -26 * f - 10 * up); q[s + 'shin'] = rot('x', -20 * f + 26 * up); q[s + 'foot'] = rot('x', 10 * up - 8 * f); q[s + 'arm'] = rot('x', 16 * f + (1 - k) * 5 * S(a)); q[s + 'fore'] = rot('x', 22 * f - 6 + (1 - k) * 8 * S(a - .5)); w = S(a + .4); m = 1 if k else .45; q[s + 'wing0'] = rot('y', -g * (14 + 20 * w) * m); q[s + 'wing1'] = rot('y', -g * (10 + 34 * S(a - .5)) * m)
        q['hips'] = rot('z', 5 * S(a) * k) @ rot('y', 3 * S(a) * k); q['chest'] = rot('z', -4 * S(a) * k) @ rot('x', (1 - k) * 3 * S(a)); q['neck'] = rot('x', 4 * S(a * (1 + k))) @ rot('z', -3 * S(a)); q['head'] = rot('x', -5 * S(a * (1 + k) + .6))
        for i in range(4): q[f'tail{i}'] = rot('z', (7 + 5 * i) * S(a - i * .8) * (1 if k else .7))
        return q, (0, 0, .012 * math.cos(2 * a) * k), .8
    if name == 'hit':
        s = S(math.pi * t ** .5); q['chest'] = rot('x', -16 * s); q['neck'] = rot('x', -26 * s) @ rot('z', 14 * s); q['head'] = rot('x', -18 * s)
        for d, g in SD: q[d + 'wing0'] = rot('y', -g * 26 * s); q[d + 'wing1'] = rot('y', -g * 34 * s); q[d + 'arm'] = rot('x', -18 * s)
        return q, (0, .05 * s, 0), 1
    if name == 'death':
        r_ = smooth(min(1, t / .35)) * (1 - smooth((t - .35) / .3)); f = smooth((t - .3) / .5); q['hips'] = rot('x', -12 * r_ + 10 * f) @ rot('y', 22 * f); q['chest'] = rot('x', -26 * r_ + 34 * f) @ rot('y', 26 * f); q['neck'] = rot('x', -44 * r_ + 62 * f) @ rot('y', 20 * f); q['head'] = rot('x', -30 * r_ + 48 * f) @ rot('y', 30 * f)
        for d, g in SD: q[d + 'wing0'] = rot('y', -g * (44 * r_ - 52 * f)); q[d + 'wing1'] = rot('y', -g * (50 * r_ - 72 * f)); q[d + 'arm'] = rot('x', -30 * r_ + 40 * f); q[d + 'fore'] = rot('x', 50 * f); q[d + 'thigh'] = rot('x', -52 * f); q[d + 'shin'] = rot('x', 58 * f)
        for i in range(4): q[f'tail{i}'] = rot('x', -(8 + 6 * i) * f) @ rot('z', 12 * i * r_)
        return q, (0, 0, -.12 * f), 1
    if name == 'breath':  # rears up, then sweeps the head while breathing
        up = smooth(t / .28) * (1 - smooth((t - .28) / .1)); br = smooth((t - .30) / .1) * (1 - smooth((t - .86) / .14)); sw = math.sin((t - .33) / .5 * 2 * math.pi) * br
        q['hips'] = rot('x', -10 * up + 6 * br); q['chest'] = rot('x', -30 * up + 16 * br) @ rot('z', 10 * sw); q['neck'] = rot('x', -46 * up + 22 * br + 3 * S(40 * t) * br) @ rot('z', 26 * sw); q['head'] = rot('x', -32 * up - 6 * br + 2 * S(55 * t) * br) @ rot('z', 34 * sw)
        for d, g in SD: q[d + 'arm'] = rot('x', -34 * up + 16 * br); q[d + 'fore'] = rot('x', -40 * up); q[d + 'wing0'] = rot('y', -g * (46 * up + 20 * br + 5 * S(30 * t) * br)); q[d + 'wing1'] = rot('y', -g * (60 * up + 22 * br))
        for i in range(4): q[f'tail{i}'] = rot('x', (8 + 4 * i) * (up - .5 * br)) @ rot('z', -14 * sw * (i + 1) / 2)
        return q, (0, .06 * up - .05 * br, 0), 1
    if name == 'atk2':  # whips round with the tail
        k = smooth((t - .3) / .5); w = smooth(t / .3) * (1 - smooth((t - .3) / .12)); T = rot('z', -38 * w + 360 * k); q = {b: T.copy() for b in q}; e = math.sin(math.pi * min(1, max(0, (t - .3) / .55)))
        for i in range(4): q[f'tail{i}'] = rot('z', -38 * w + 360 * k - (16 + 13 * i) * e) @ rot('x', -10 * e)
        q['neck'] = T @ rot('x', 20 * e) @ rot('z', 18 * e); q['head'] = T @ rot('x', 16 * e)
        for d, g in SD: q[d + 'wing0'] = T @ rot('y', -g * (30 * w + 34 * e)); q[d + 'wing1'] = T @ rot('y', -g * (20 * w + 30 * e))
        return q, (0, 0, 0), 1
    if name == 'roar':
        up = smooth(t / .3) * (1 - smooth((t - .78) / .22)); v = S(60 * t) * up * (t > .3); q['hips'] = rot('x', -14 * up); q['chest'] = rot('x', -24 * up); q['neck'] = rot('x', -30 * up + 2 * v); q['head'] = rot('x', -22 * up + 3 * v)
        for d, g in SD: q[d + 'arm'] = rot('x', -30 * up) @ rot('y', -g * 30 * up); q[d + 'fore'] = rot('x', -20 * up); q[d + 'wing0'] = rot('y', -g * (58 * up + 3 * v)); q[d + 'wing1'] = rot('y', -g * (76 * up + 5 * v))
        for i in range(4): q[f'tail{i}'] = rot('x', (9 + 4 * i) * up) @ rot('z', 8 * S(a + i))
        return q, (0, .04 * up, 0), 1
    up, dn = beat(t)
    q['hips'] = rot('x', -14 * up + 12 * dn); q['chest'] = rot('x', -26 * up + 24 * dn); q['neck'] = rot('x', -38 * up + 34 * dn); q['head'] = rot('x', -20 * up + 14 * dn)
    for d, g in SD:
        q[d + 'arm'] = rot('x', -40 * up + 10 * dn) @ rot('y', -g * 20 * up); q[d + 'fore'] = rot('x', -55 * up + 5 * dn); q[d + 'wing0'] = rot('y', -g * (38 * up - 26 * dn)); q[d + 'wing1'] = rot('y', -g * (55 * up - 40 * dn))
    for i in range(4): q[f'tail{i}'] = rot('x', (10 + 5 * i) * (up - dn * .6)) @ rot('z', 10 * i * S(a))
    return q, (0, .05 * up - .14 * dn, 0), 1

def crab_joints(a):
    J = {}; own = {}
    for b in a.data.bones:
        m = re.match(r'(L|R)_(fore|hind)leg_jnt(\d)', b.name); k = None
        if m: n = int(m[3]) - (0 if m[2] == 'fore' else 4); k = m[1] + m[2] + str(1 if n <= 2 else 2); J.setdefault(m[1] + m[2] + 'j' + str(n), np.array(a.matrix_world @ a.pose.bones[b.name].head))
        elif b.name.startswith('wing'): k = 'crest'; J.setdefault('crest', np.array(a.matrix_world @ a.pose.bones[b.name].head))
        else: J.setdefault('body', np.array(a.matrix_world @ a.pose.bones[b.name].head))
        own[b.name] = k or 'body'
    return J, own
def crab_bones(J):
    S = {'body': (J['body'], J['body'] + [0, .1, 0]), 'crest': (J['crest'], J['crest'] + [0, .1, .1])}
    for s in 'LR':
        for k in ('fore', 'hind'): S[s + k + '1'] = (J[s + k + 'j1'], J[s + k + 'j3']); S[s + k + '2'] = (J[s + k + 'j3'], J[s + k + 'j4'])
    return S
CRAB_PAR = {'body': None, 'crest': 'body', **{s + k + '1': 'body' for s in 'LR' for k in ('fore', 'hind')}, **{s + k + '2': s + k + '1' for s in 'LR' for k in ('fore', 'hind')}}
def crab_pose(name, t, sk):
    a = 2 * math.pi * t; q = {b: np.eye(3) for b in sk.par}; S = math.sin
    if name == 'walk':
        for s, g in (('L', 1), ('R', -1)):
            for k, o in (('fore', 0), ('hind', math.pi)):
                ph = a + o + (0 if s == 'L' else math.pi); f = S(ph); up = max(0, math.cos(ph)); q[s + k + '1'] = rot('z', -g * 20 * f) @ rot('y', -g * 16 * up); q[s + k + '2'] = q[s + k + '1'] @ rot('y', -g * 14 * up)
        q['body'] = rot('y', 5 * S(a)) @ rot('x', 3 * S(2 * a)); q['crest'] = q['body'] @ rot('x', 8 * S(a + 1)); return q, (0, 0, .02 * abs(S(a))), .8
    if name == 'idle':
        q['body'] = rot('x', 3 * S(a)) @ rot('y', 2 * S(a + 1)); q['crest'] = q['body'] @ rot('x', 7 * S(a - .6))
        for s in 'LR': q[s + 'fore1'] = rot('x', -6 + 5 * S(a + (s == 'L') * 1.5)); q[s + 'fore2'] = rot('x', -10 + 9 * S(a + (s == 'L') * 1.5 - .4))
        return q, (0, 0, .015 * S(a)), 1
    if name == 'hit':
        s = S(math.pi * t ** .5); q['body'] = rot('x', -20 * s); q['crest'] = rot('x', -34 * s)
        for d in 'LR': q[d + 'fore1'] = rot('x', -34 * s); q[d + 'fore2'] = rot('x', -44 * s)
        return q, (0, .06 * s, .03 * s), 1
    if name == 'death':  # tips over onto its back, legs curl
        f = smooth(t / .6); w = rot('x', -172 * f); j = math.sin(math.pi * min(1, t / .6)); q = {b: w.copy() for b in q}
        for s, g in (('L', 1), ('R', -1)):
            for k in ('fore', 'hind'): c = 34 * smooth((t - .5) / .4) + 10 * S(22 * t) * (1 - t); q[s + k + '1'] = w @ rot('y', g * c); q[s + k + '2'] = w @ rot('y', g * 2 * c)
        return q, (0, .1 * f, .35 * j), 1
    up, dn = beat(t, .36) if name == 'attack' else (0, 0)
    if name == 'atk2':  # one claw after the other
        for d, o in (('L', 0), ('R', .34)): u, n = beat(min(1, max(0, (t - o) / .62)), .4); q[d + 'fore1'] = rot('x', -62 * u + 24 * n) @ rot('z', (14 if d == 'L' else -14) * u); q[d + 'fore2'] = rot('x', -80 * u + 34 * n) @ rot('z', (14 if d == 'L' else -14) * u); up += u / 2; dn += n / 2
        q['body'] = rot('x', -12 * up + 10 * dn) @ rot('z', 16 * S(a)); q['crest'] = q['body'] @ rot('x', -12 * up + 12 * dn); return q, (0, .03 * up - .16 * dn, 0), 1
    q['body'] = rot('x', -30 * up + 14 * dn); q['crest'] = q['body'] @ rot('x', -14 * up + 16 * dn)
    for d in 'LR':
        q[d + 'fore1'] = rot('x', -75 * up + 22 * dn); q[d + 'fore2'] = rot('x', -95 * up + 30 * dn); q[d + 'hind1'] = rot('x', -6 * up); q[d + 'hind2'] = np.eye(3)
    return q, (0, .05 * up - .22 * dn, .05 * up), 1

# ------------------------------------------------------------------ plain glTF skinning (Blender's importer guesses a wrong rest pose for some IK bones)
def gltf_skin(path, objs, clips, over=None, pre=None, stick=None, face=0, rest=None):
    """clips: {our name: (glTF animation, from s, to s)}
    over(name, phase) -> [(joint, rotation[, regex of further nodes])]: turned about that joint in Blender axes with everything below it, on top of the clip
    pre: {mesh node: scale of its vertices}, stick: (regex of loose nodes, regex of joints): each follows the nearest joint in `over`, face: turns the model (degrees), rest: (glTF animation, s) of the rest pose when the first of the walk hides parts"""
    g = json.load(open(path)); buf = [open(os.path.join(os.path.dirname(path), b['uri']), 'rb').read() for b in g['buffers']]
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; dt = {5126: '<f4', 5123: '<u2', 5121: 'u1', 5125: '<u4'}[a['componentType']]; n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or n * np.dtype(dt).itemsize
        return np.ndarray((a['count'], n), dt, buf[v['buffer']], o, (st, np.dtype(dt).itemsize)).astype(float)
    N = g['nodes']; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}; SK = [(s['joints'], acc(s['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1), {N[j]['name']: k for k, j in enumerate(s['joints'])}) for s in g['skins']]; G2B = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]]); FACE = np.eye(4); FACE[:3, :3] = G2B.T @ rot('z', face) @ G2B; loose = {}
    anim = {a['name']: [(c['target']['node'], c['target']['path'], acc(a['samplers'][c['sampler']]['input'])[:, 0], acc(a['samplers'][c['sampler']]['output'])) for c in a['channels']] for a in g['animations'] if a['name'] in [c[0] for c in clips.values()] + [rest[0] if rest else None]}
    def below(i): return [i] + [k for c in N[i].get('children', []) + [a for a, b in loose.items() if b == i] for k in below(c)]
    def worlds(name, t, extra=()):
        T = {}
        for n, p, ts, v in anim[name]:
            if len(v) != len(ts): v = v.reshape(len(ts), 3, -1)[:, 1]
            i = int(np.clip(np.searchsorted(ts, t) - 1, 0, max(0, len(ts) - 2))); j = min(i + 1, len(ts) - 1); k = 0 if i == j else np.clip((t - ts[i]) / (ts[j] - ts[i]), 0, 1); a, b = v[i], v[j]
            if p == 'rotation' and a @ b < 0: b = -b
            T[n, p] = a + (b - a) * k
        W = {}
        def w(i):
            if i not in W:
                n = N[i]; M = np.eye(4)
                if 'matrix' in n and not any((i, p) in T for p in ('translation', 'rotation', 'scale')): M = np.array(n['matrix'], float).reshape(4, 4).T
                else: M[:3, :3] = qmat(np.array(T.get((i, 'rotation'), n.get('rotation', (0, 0, 0, 1))), float)) * np.array(T.get((i, 'scale'), n.get('scale', (1, 1, 1)))); M[:3, 3] = T.get((i, 'translation'), n.get('translation', (0, 0, 0)))
                W[i] = w(par[i]) @ M if i in par else FACE @ M
            return W[i]
        for i in range(len(N)): w(i)
        for j, R, *more in extra:
            i = names[j]; grp = set(below(i)) | {k for n, k in names.items() if more and re.search(more[0], n)}; A = np.eye(4); A[:3, :3] = G2B.T @ R @ G2B; p = W[i][:3, 3]; A[:3, 3] = p - A[:3, :3] @ p
            for k in grp: W[k] = A @ W[k]
        return W
    names = {n['name']: i for i, n in enumerate(N) if 'name' in n}; an, a, b = clips['walk']; ext = (lambda n, t: over(n, t) or ()) if over else lambda n, t: (); W0 = worlds(*rest) if rest else worlds(an, a)
    if stick:
        q = [i for n, i in names.items() if re.search(stick[1], n)]
        for n, i in names.items():
            if re.search(stick[0], n): loose[i] = min(q, key=lambda k: np.linalg.norm(W0[k][:3, 3] - W0[i][:3, 3]))
        print('STICK', {N[a]['name']: N[b]['name'] for a, b in loose.items()})
    B0 = [np.array([W0[j] for j in s[0]]) for s in SK]; skin = lambda o: N[names[o.name]].get('skin', 0)
    def weights(o):
            idx = SK[skin(o)][2]; w = np.zeros((len(o.data.vertices), len(idx))); gi = [idx.get(x.name) for x in o.vertex_groups]
            for v in o.data.vertices:
                for q in v.groups:
                    if gi[q.group] is not None: w[v.index, gi[q.group]] += q.weight
            return w / np.maximum(1e-9, w.sum(1, keepdims=True))
    for o in objs:  # put the untouched source vertices into the first pose of the walk, which becomes the new rest pose
        node = names[o.name]; pr = g['meshes'][N[node]['mesh']]['primitives']; assert len(pr) == 1; co = acc(pr[0]['attributes']['POSITION']); assert len(co) == len(o.data.vertices), (len(co), len(o.data.vertices)); co = np.c_[co * (pre or {}).get(o.name, 1), np.ones(len(co))]
        p = np.einsum('vj,jab,vb->va', weights(o), B0[skin(o)] @ SK[skin(o)][1], co, optimize=True) if o.vertex_groups else co @ W0[node].T
        if o.data.users > 1: o.data = o.data.copy()
        o.parent = None; o.matrix_world = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
        for m in list(o.modifiers): o.modifiers.remove(m)
        o.data.vertices.foreach_set('co', np.c_[p[:, 0], -p[:, 2], p[:, 1]].astype(np.float32).ravel()); o.data.update()
    inv = [np.linalg.inv(b + np.eye(4) * 1e-12) for b in B0]
    def bind(objs):
        parts = []
        for o in objs: co = np.array([v.co[:] for v in o.data.vertices]); parts.append((np.c_[co[:, 0], co[:, 2], -co[:, 1], np.ones(len(co))], weights(o) if o.vertex_groups else None, names[o.name], skin(o)))
        def gen(name, t, _):
            an, a, b = clips[name]; W = worlds(an, a + (b - a) * t, ext(name, t)); S = [np.array([W[j] for j in s[0]]) @ v for s, v in zip(SK, inv)]; out = []
            for co, w, node, si in parts: p = np.einsum('vj,jab,vb->va', w, S[si], co, optimize=True) if w is not None else co @ (W[node] @ np.linalg.inv(W0[node])).T; out.append(np.c_[p[:, 0], -p[:, 2], p[:, 1]])
            return np.concatenate(out)
        return gen
    return bind

# ------------------------------------------------------------------ whole-body motion laid over a model (static or idling)
def hopper(lean=18, hop=.16):
    def post(name, t, v):
        lo = v[:, 2].min(); h = np.ptp(v[:, 2]); c = v.mean(0) * [1, 1, 0]; p = v - c - [0, 0, lo]; k = np.clip(p[:, 2] / h, 0, 1)
        if name == 'idle': a = math.sin(2 * math.pi * t); z = 1 + .035 * a; up = 0; th = math.radians(2.5) * math.sin(2 * math.pi * t + 1) * k
        elif name == 'hit': a = math.sin(math.pi * t ** .5); z = 1 - .10 * a; up = 0; th = -math.radians(24) * a * k
        elif name == 'death': a = smooth(t / .55); z = 1; up = .10 * h * math.sin(math.pi * min(1, t / .55)) + .16 * h * a; th = -math.radians(90) * a * np.ones(len(p))
        elif name == 'walk': a = math.sin(math.pi * t); z = 1 + .10 * a - .12 * max(0, 1 - 6 * min(t, 1 - t)); up = hop * h * a; th = math.radians(7) * math.sin(2 * math.pi * t) * np.ones(len(p))
        elif name == 'atk2': a = smooth(t / .3) * (1 - smooth((t - .3) / .15)); f = max(0, math.sin(math.pi * min(1, max(0, (t - .3) / .4)))); z = 1 - .22 * a + .10 * f - .16 * max(0, math.sin(math.pi * min(1, max(0, (t - .7) / .3)))); up = .42 * h * f; th = np.radians(lean * 1.3 * f - 8 * a) * k; p[:, 1] -= .22 * h * f
        else: u, d = beat(t, .36); s = d - u; z = 1 + (.12 * s if s < 0 else .06 * s); up = 0; th = np.radians(lean * 2.4 * s if s > 0 else lean * s) * k ** 1.2; p[:, 1] -= .10 * h * max(0, s)
        p[:, 2] *= z; p[:, :2] /= math.sqrt(z); y = p[:, 1].copy(); q = p[:, 2].copy(); p[:, 1] = y * np.cos(th) - q * np.sin(th); p[:, 2] = np.maximum(0, q * np.cos(th) + y * np.sin(th)) + up
        return p + c + [0, 0, lo]
    return post
