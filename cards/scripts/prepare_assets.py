#!/usr/bin/env python3
"""Convert 3D models into self-contained glTF JSON files in public/gen/.

Claude artifacts do not serve .glb / .vrm / .bin, so every model is turned
into one .json file plus its images in public/gen/img/. The binary buffer is
kept inside the JSON as base64 text; the game decodes it itself and hands
GLTFLoader a GLB in memory (Safari in the artifact page refuses to fetch
data: URLs, so nothing may be loaded from one). The images become ordinary
files.  (Old note: glTF whose buffers and images are embedded as data:
URIs). three.js' GLTFLoader reads these like any other glTF; VRM extensions
are kept, so @pixiv/three-vrm still works.

Inputs:
  assets-src/models/*.glb                      (Blender table, chips)
  assets-src/models/<name>/<name>.gltf         (Poly Haven, external .bin/.jpg)
  ../volley/public/vrm/*.vrm                   (the CPU characters)
Output:
  public/gen/<name>.json, public/gen/vrm/<name>.json, public/gen/vrm/index.json

Run:  python3 scripts/prepare_assets.py   (also run by `npm run prepare-assets`)
"""
import base64, hashlib, json, mimetypes, os, struct, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets-src', 'models')
VRM_SRC = os.path.join(ROOT, '..', 'volley', 'public', 'vrm')
OUT = os.path.join(ROOT, 'public', 'gen')


def data_uri(raw, mime):
    return f'data:{mime};base64,' + base64.b64encode(raw).decode()


def read_glb_raw(path):
    b = open(path, 'rb').read()
    magic, _, length = struct.unpack('<III', b[:12])
    if magic != 0x46546C67:
        raise ValueError(f'{path}: not a GLB')
    off, js, binc = 12, None, b''
    while off < length:
        clen, ctype = struct.unpack('<II', b[off:off + 8])
        chunk = b[off + 8:off + 8 + clen]
        off += 8 + clen
        if ctype == 0x4E4F534A:
            js = json.loads(chunk)
        elif ctype == 0x004E4942:
            binc = chunk
    return js, binc


COMP = {5126: 4, 5125: 4, 5123: 2, 5122: 2, 5121: 1, 5120: 1}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT2': 4, 'MAT3': 9, 'MAT4': 16}
# 表情のうち、ゲームで使うもの(口の形 a/i/u/e/o などは使わない)
KEEP_V1 = {'happy', 'sad', 'surprised', 'angry', 'relaxed', 'blink', 'blinkLeft', 'blinkRight', 'neutral',
           'lookUp', 'lookDown', 'lookLeft', 'lookRight'}
KEEP_V0 = {'joy', 'sorrow', 'angry', 'fun', 'blink', 'blink_l', 'blink_r', 'neutral',
           'lookup', 'lookdown', 'lookleft', 'lookright'}


def accessor_nonzero(js, binc, ai):
    """モーフの差分がすべて 0 なら False"""
    a = js['accessors'][ai]
    if 'sparse' in a:
        return a['sparse']['count'] > 0
    if 'max' in a and 'min' in a:
        return any(abs(v) > 1e-7 for v in a['max'] + a['min'])
    bv = js['bufferViews'][a['bufferView']]
    o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = a['count'] * NCOMP[a['type']]
    return any(abs(v) > 1e-7 for v in struct.unpack_from(f'<{n}f', binc, o))


def slim_vrm(js, binc):
    """スマホのメモリに収まるよう、使わない表情のモーフと、モーフの法線を捨てる。
    モーフが1つも効かない部分(体など)は、モーフなしの別メッシュに分ける。"""
    ext = js.get('extensions', {})
    v1 = ext.get('VRMC_vrm')
    used = {}  # mesh -> set(target index)
    if v1:
        node_mesh = {i: n.get('mesh') for i, n in enumerate(js['nodes'])}
        exprs = v1.get('expressions', {})
        groups = [(k, e) for k, e in exprs.get('preset', {}).items()] + [(k, e) for k, e in exprs.get('custom', {}).items()]
        for name, e in groups:
            if name not in KEEP_V1:
                e['morphTargetBinds'] = [] if name in exprs.get('preset', {}) else e.get('morphTargetBinds', [])
                if name in exprs.get('custom', {}):
                    e['morphTargetBinds'] = []
            for b in e.get('morphTargetBinds', []):
                used.setdefault(node_mesh[b['node']], set()).add(b['index'])
    else:
        bsm = ext['VRM']['blendShapeMaster']
        for g in bsm['blendShapeGroups']:
            pn = g.get('presetName', 'unknown')
            keep = pn in KEEP_V0 or (pn == 'unknown' and g.get('name', '').lower() in ('surprised', 'surprise'))
            if not keep:
                g['binds'] = []
            for b in g.get('binds', []):
                used.setdefault(b['mesh'], set()).add(b['index'])
    remap = {}
    new_nodes = []
    for mi, m in enumerate(js['meshes']):
        prims = m['primitives']
        if not prims or 'targets' not in prims[0]:
            continue
        keep = sorted(used.get(mi, set()))
        remap[mi] = {old: new for new, old in enumerate(keep)}
        with_t, without_t = [], []
        for pr in prims:
            tg = [{'POSITION': pr['targets'][i]['POSITION']} for i in keep if 'POSITION' in pr['targets'][i]]
            if keep and any(accessor_nonzero(js, binc, t['POSITION']) for t in tg):
                pr['targets'] = tg
                with_t.append(pr)
            else:
                pr.pop('targets', None)
                without_t.append(pr)
        if 'weights' in m:
            m['weights'] = [m['weights'][i] for i in keep]
        names = m.get('extras', {}).get('targetNames')
        if names:
            m['extras']['targetNames'] = [names[i] for i in keep]
        if with_t and without_t:
            m['primitives'] = with_t
            js['meshes'].append({'name': m.get('name', '') + '_static', 'primitives': without_t})
            new_nodes.append((mi, len(js['meshes']) - 1))
        elif without_t:
            for pr in without_t:
                pr['targets'] = [{'POSITION': pr_t} for pr_t in []]
            # 全部効かない: モーフの無いメッシュにしてよいが、表情の参照が残ると困るので空にしておく
            m['primitives'] = without_t
            for pr in without_t:
                pr.pop('targets', None)
            m.pop('weights', None)
            remap[mi] = {}
    # 分けたメッシュ用のノードを、元のノードの隣に足す
    for mi, nmi in new_nodes:
        for ni, n in enumerate(list(js['nodes'])):
            if n.get('mesh') == mi:
                nn = {k: v for k, v in n.items() if k not in ('children', 'mesh', 'name')}
                nn['mesh'] = nmi
                nn['name'] = n.get('name', '') + '_static'
                js['nodes'].append(nn)
                new_i = len(js['nodes']) - 1
                parent = next((p for p in js['nodes'] if ni in p.get('children', [])), None)
                if parent is not None:
                    parent['children'].append(new_i)
                else:
                    for sc in js['scenes']:
                        if ni in sc['nodes']:
                            sc['nodes'].append(new_i)
    # 表情の参照番号を付け直す
    if v1:
        node_mesh = {i: n.get('mesh') for i, n in enumerate(js['nodes'])}
        for e in list(v1['expressions'].get('preset', {}).values()) + list(v1['expressions'].get('custom', {}).values()):
            e['morphTargetBinds'] = [dict(b, index=remap[node_mesh[b['node']]][b['index']]) for b in e.get('morphTargetBinds', [])
                                     if b['index'] in remap.get(node_mesh[b['node']], {})]
    else:
        for g in ext['VRM']['blendShapeMaster']['blendShapeGroups']:
            g['binds'] = [dict(b, index=remap[b['mesh']][b['index']]) for b in g.get('binds', []) if b['index'] in remap.get(b['mesh'], {})]
    return compact(js, binc)


def compact(js, binc):
    """使われなくなったデータをバッファから取り除く"""
    acc_used = set()
    for m in js['meshes']:
        for pr in m['primitives']:
            acc_used.update(pr['attributes'].values())
            if 'indices' in pr:
                acc_used.add(pr['indices'])
            for t in pr.get('targets', []):
                acc_used.update(t.values())
    for sk in js.get('skins', []):
        if 'inverseBindMatrices' in sk:
            acc_used.add(sk['inverseBindMatrices'])
    for an in js.get('animations', []):
        for sm in an['samplers']:
            acc_used.update((sm['input'], sm['output']))
    acc_order = sorted(acc_used)
    acc_map = {o: n for n, o in enumerate(acc_order)}
    bv_used = set()
    for ai in acc_order:
        a = js['accessors'][ai]
        if 'bufferView' in a:
            bv_used.add(a['bufferView'])
        if 'sparse' in a:
            bv_used.add(a['sparse']['indices']['bufferView'])
            bv_used.add(a['sparse']['values']['bufferView'])
    for im in js.get('images', []):
        if 'bufferView' in im:
            bv_used.add(im['bufferView'])
    bv_order = sorted(bv_used)
    bv_map = {o: n for n, o in enumerate(bv_order)}
    out = bytearray()
    new_bvs = []
    for bi in bv_order:
        bv = dict(js['bufferViews'][bi])
        o = bv.get('byteOffset', 0)
        data = binc[o:o + bv['byteLength']]
        while len(out) % 4:
            out.append(0)
        bv['byteOffset'] = len(out)
        bv['buffer'] = 0
        out += data
        new_bvs.append(bv)
    new_acc = []
    for ai in acc_order:
        a = dict(js['accessors'][ai])
        if 'bufferView' in a:
            a['bufferView'] = bv_map[a['bufferView']]
        if 'sparse' in a:
            sp = json.loads(json.dumps(a['sparse']))
            sp['indices']['bufferView'] = bv_map[sp['indices']['bufferView']]
            sp['values']['bufferView'] = bv_map[sp['values']['bufferView']]
            a['sparse'] = sp
        new_acc.append(a)
    for m in js['meshes']:
        for pr in m['primitives']:
            pr['attributes'] = {k: acc_map[v] for k, v in pr['attributes'].items()}
            if 'indices' in pr:
                pr['indices'] = acc_map[pr['indices']]
            if 'targets' in pr:
                pr['targets'] = [{k: acc_map[v] for k, v in t.items()} for t in pr['targets']]
    for sk in js.get('skins', []):
        if 'inverseBindMatrices' in sk:
            sk['inverseBindMatrices'] = acc_map[sk['inverseBindMatrices']]
    for an in js.get('animations', []):
        for sm in an['samplers']:
            sm['input'], sm['output'] = acc_map[sm['input']], acc_map[sm['output']]
    for im in js.get('images', []):
        if 'bufferView' in im:
            im['bufferView'] = bv_map[im['bufferView']]
    js['accessors'], js['bufferViews'] = new_acc, new_bvs
    js['buffers'] = [{'byteLength': len(out), 'uri': data_uri(bytes(out), 'application/octet-stream')}]
    return js


def morph_mb(js):
    """three.js がモーフに使うおおよそのメモリ(MB)"""
    t = 0
    for m in js['meshes']:
        for pr in m['primitives']:
            n = js['accessors'][pr['attributes']['POSITION']]['count']
            t += n * 12 * sum(len(x) for x in pr.get('targets', []))
    return t / 1e6


def read_gltf_raw(path):
    base = os.path.dirname(path)
    js = json.load(open(path))
    assert len(js.get('buffers', [])) == 1, path
    binc = open(os.path.join(base, js['buffers'][0]['uri']), 'rb').read()
    for im in js.get('images', []):
        if 'uri' in im and not im['uri'].startswith('data:'):
            im['_file'] = os.path.join(base, im['uri'])
    return js, binc


EXT = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp'}


SEEN = {}


def externalize_images(js, binc, name):
    """画像をふつうのファイル(gen/img/)に書き出し、glTF からはその名前で参照する"""
    os.makedirs(os.path.join(OUT, 'img'), exist_ok=True)
    for i, im in enumerate(js.get('images', [])):
        if 'bufferView' in im:
            bv = js['bufferViews'][im.pop('bufferView')]
            o = bv.get('byteOffset', 0)
            raw = binc[o:o + bv['byteLength']]
            mime = im.pop('mimeType', 'image/png')
        elif '_file' in im:
            f = im.pop('_file')
            raw = open(f, 'rb').read()
            mime = mimetypes.guess_type(f)[0] or 'image/jpeg'
        elif im.get('uri', '').startswith('data:'):
            head, b64 = im['uri'].split(',', 1)
            raw = base64.b64decode(b64)
            mime = head[5:].split(';')[0]
        else:
            continue
        if raw[:8] == b'\x89PNG\r\n\x1a\n':
            mime = 'image/png'
        elif raw[:3] == b'\xff\xd8\xff':
            mime = 'image/jpeg'
        # 同じ画像(卓どうしで共通の質感など)は1つのファイルにまとめる
        h = hashlib.sha1(raw).hexdigest()
        fn = SEEN.get(h) or f'{name}_{i}.{EXT.get(mime, "png")}'
        if h not in SEEN:
            SEEN[h] = fn
            with open(os.path.join(OUT, 'img', fn), 'wb') as f:
                f.write(raw)
        im.pop('mimeType', None)
        im['uri'] = 'img/' + fn


def write(js, out):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w') as f:
        json.dump(js, f, separators=(',', ':'))
    print(f'  {os.path.relpath(out, ROOT)}  {os.path.getsize(out) / 1e6:.1f} MB')


def main():
    import shutil
    shutil.rmtree(os.path.join(OUT, 'img'), ignore_errors=True)
    print('models:')
    for name in sorted(os.listdir(SRC)):
        p = os.path.join(SRC, name)
        if name.endswith('.glb'):
            n = name[:-4]
            js, binc = read_glb_raw(p)
        elif os.path.isdir(p) and os.path.exists(os.path.join(p, name + '.gltf')):
            n = name
            js, binc = read_gltf_raw(os.path.join(p, name + '.gltf'))
        else:
            continue
        externalize_images(js, binc, n)
        write(compact(js, binc), os.path.join(OUT, n + '.json'))
    print('vrm:')
    names = []
    if not os.path.isdir(VRM_SRC):
        print('  ../volley/public/vrm がありません（VRMなしで、仮の人形で動きます）', file=sys.stderr)
    else:
        for f in sorted(os.listdir(VRM_SRC)):
            if f.lower().endswith('.vrm'):
                n = f[:-4]
                js, binc = read_glb_raw(os.path.join(VRM_SRC, f))
                externalize_images(js, binc, 'vrm_' + n)
                js = slim_vrm(js, binc)
                print(f'  {n}: モーフのメモリ およそ {morph_mb(js):.0f} MB')
                write(js, os.path.join(OUT, 'vrm', n + '.json'))
                names.append(n)
    os.makedirs(os.path.join(OUT, 'vrm'), exist_ok=True)
    json.dump(names, open(os.path.join(OUT, 'vrm', 'index.json'), 'w'))
    # 読み込みの進み具合を出すための、ファイルの大きさの一覧
    sizes = {}
    for d, _, fs in os.walk(OUT):
        for f in fs:
            if f.endswith('.json') and f not in ('index.json', 'sizes.json'):
                sizes[os.path.relpath(os.path.join(d, f), os.path.join(ROOT, 'public')).replace(os.sep, '/')] = os.path.getsize(os.path.join(d, f))
    json.dump(sizes, open(os.path.join(OUT, 'sizes.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
