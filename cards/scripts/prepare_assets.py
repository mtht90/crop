#!/usr/bin/env python3
"""Convert 3D models into self-contained glTF JSON files in public/gen/.

Claude artifacts do not serve .glb / .vrm / .bin, so every model is turned
into one .json file (a glTF whose buffers and images are embedded as data:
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
import base64, json, mimetypes, os, struct, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets-src', 'models')
VRM_SRC = os.path.join(ROOT, '..', 'volley', 'public', 'vrm')
OUT = os.path.join(ROOT, 'public', 'gen')


def data_uri(raw, mime):
    return f'data:{mime};base64,' + base64.b64encode(raw).decode()


def read_glb(path):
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
    if binc:
        js['buffers'][0]['uri'] = data_uri(binc, 'application/octet-stream')
    return js


def read_gltf(path):
    base = os.path.dirname(path)
    js = json.load(open(path))
    for buf in js.get('buffers', []):
        if 'uri' in buf and not buf['uri'].startswith('data:'):
            buf['uri'] = data_uri(open(os.path.join(base, buf['uri']), 'rb').read(), 'application/octet-stream')
    for im in js.get('images', []):
        if 'uri' in im and not im['uri'].startswith('data:'):
            p = os.path.join(base, im['uri'])
            im['uri'] = data_uri(open(p, 'rb').read(), mimetypes.guess_type(p)[0] or 'image/jpeg')
    return js


def write(js, out):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w') as f:
        json.dump(js, f, separators=(',', ':'))
    print(f'  {os.path.relpath(out, ROOT)}  {os.path.getsize(out) / 1e6:.1f} MB')


def main():
    print('models:')
    for name in sorted(os.listdir(SRC)):
        p = os.path.join(SRC, name)
        if name.endswith('.glb'):
            write(read_glb(p), os.path.join(OUT, name[:-4] + '.json'))
        elif os.path.isdir(p) and os.path.exists(os.path.join(p, name + '.gltf')):
            write(read_gltf(os.path.join(p, name + '.gltf')), os.path.join(OUT, name + '.json'))
    print('vrm:')
    names = []
    if not os.path.isdir(VRM_SRC):
        print('  ../volley/public/vrm がありません（VRMなしで、仮の人形で動きます）', file=sys.stderr)
    else:
        for f in sorted(os.listdir(VRM_SRC)):
            if f.lower().endswith('.vrm'):
                n = f[:-4]
                write(read_glb(os.path.join(VRM_SRC, f)), os.path.join(OUT, 'vrm', n + '.json'))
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
