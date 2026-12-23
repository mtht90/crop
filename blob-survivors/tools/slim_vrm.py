"""Make the avatars in public/assets/vrm smaller without a visible change (the game downloads them on phones).
Drops the expressions the game never plays (it uses blink, joy, sorrow, fun, and the look ones where the eyes are moved by
them) with their morph targets, drops unused texture coordinates, stores indices in 16 bits, and rounds vertex data
to steps finer than a pixel so that it compresses well.  usage: python3 -I tools/slim_vrm.py in.vrm out.vrm"""
import json, struct, sys
import numpy as np
T = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
W = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
STEP = {'POSITION': 2 ** -14, 'NORMAL': 2 ** -8, 'TEXCOORD_0': 2 ** -14, 'TEXCOORD_1': 2 ** -14, 'WEIGHTS_0': 2 ** -10}

d = open(sys.argv[1], 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; j = json.loads(d[20:20 + n]); b = d[28 + n:]
assert not j.get('animations') and not any('sparse' in a for a in j['accessors'])
V = j['extensions']['VRM']; bs = V['blendShapeMaster']; keep = {'blink', 'joy', 'sorrow', 'fun'}
if V.get('firstPerson', {}).get('lookAtTypeName') == 'BlendShape': keep |= {'lookup', 'lookdown', 'lookleft', 'lookright'}
bs['blendShapeGroups'] = [g for g in bs['blendShapeGroups'] if (g.get('presetName') or '').lower() in keep]
use = {}  # mesh -> old target -> new target
for g in bs['blendShapeGroups']:
    for x in g.get('binds', []): m = use.setdefault(x['mesh'], {}); x['index'] = m.setdefault(x['index'], len(m))

out, views, accs, seen = bytearray(), [], [], {}
def view(data: bytes, **k):
    out.extend(b'\0' * (-len(out) % 4)); views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data), **k}); out.extend(data); return len(views) - 1
def acc(i, kind):
    if i in seen: return seen[i]
    a = dict(j['accessors'][i]); v = j['bufferViews'][a['bufferView']]; w = W[a['type']]; assert 'byteStride' not in v
    x = np.frombuffer(b, T[a['componentType']], a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)
    if kind == 'idx' and x.max(initial=0) < 65535: x = x.astype(np.uint16); a['componentType'] = 5123
    if kind in STEP and a['componentType'] == 5126:
        x = (np.round(x / STEP[kind]) * STEP[kind] + 0.0).astype(np.float32)
        if kind == 'POSITION': a['min'], a['max'] = x.min(0).tolist(), x.max(0).tolist()
    a.pop('byteOffset', None); a['bufferView'] = view(x.tobytes(), **({'target': v['target']} if 'target' in v else {})); accs.append(a); seen[i] = len(accs) - 1; return seen[i]

uv1 = '"texCoord": 1' in json.dumps(j['materials'])
for mi, m in enumerate(j['meshes']):
    order = [o for o, _ in sorted(use.get(mi, {}).items(), key=lambda t: t[1])]
    for p in m['primitives']:
        p['indices'] = acc(p['indices'], 'idx'); p['attributes'] = {k: acc(i, k) for k, i in p['attributes'].items() if uv1 or k != 'TEXCOORD_1'}
        t = [{k: acc(p['targets'][o][k], k) for k in p['targets'][o] if k != 'TANGENT'} for o in order] if p.get('targets') else []
        p.pop('targets', None); (p.get('extras') or {}).pop('targetNames', None)
        if t: p['targets'] = t
    m.pop('weights', None); (m.get('extras') or {}).pop('targetNames', None)
for s in j['skins']: s['inverseBindMatrices'] = acc(s['inverseBindMatrices'], 'raw')
for i in j['images']: v = j['bufferViews'][i['bufferView']]; o = v.get('byteOffset', 0); i['bufferView'] = view(b[o:o + v['byteLength']])
out.extend(b'\0' * (-len(out) % 4)); j.update(accessors=accs, bufferViews=views, buffers=[{'byteLength': len(out)}])
s = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode(); s += b' ' * (-len(s) % 4)
open(sys.argv[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(out)) + struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(out), 0x004E4942) + out)
