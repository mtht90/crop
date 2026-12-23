"""Make a copy of dist/ for a static artifact host: only file types it serves, few files (a page may hold 512) and small ones.
- everything the first screen needs is joined into packs: pack/N.json = base64 of gzip of the joined files, listed in index.html
- avatars: <id>.json, gzip + base64, with the half-size images; monsters: <name>.json with the mesh (gzip) and the picture
- effect and nature textures are the half-size set (public/assets/lite)
src/core/files.ts reads these when built with VITE_PACKED=1.  usage: python3 tools/pack-artifact.py dist dist-artifact"""
import base64, glob, gzip, json, os, shutil, struct, sys

src, dst = sys.argv[1], sys.argv[2]
shutil.rmtree(dst, ignore_errors=True); shutil.copytree(src, dst); os.chdir(dst)
rd = lambda p: open(p, 'rb').read()
gz = lambda b: gzip.compress(b, 9, mtime=0)
b64 = lambda b: base64.b64encode(b).decode()
def put(p, o): json.dump(o, open(p, 'w'), separators=(',', ':'))

def glb(js: dict, bin_: bytes) -> bytes:
    j = json.dumps(js, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * (-len(j) % 4); bin_ += b'\0' * (-len(bin_) % 4)
    body = struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(bin_), 0x004E4942) + bin_
    return struct.pack('<III', 0x46546C67, 2, 12 + len(body)) + body

def lite_vrm(d: bytes, pack: bytes) -> bytes:
    n = struct.unpack_from('<I', d, 12)[0]; j = json.loads(d[20:20 + n]); b = d[28 + n:]; hl = struct.unpack_from('<I', pack)[0]; head = json.loads(pack[4:4 + hl]); body = pack[4 + hl:]
    new = {}
    for i, (o, l) in head.items(): new[j['images'][int(i)]['bufferView']] = body[o:o + l]; j['images'][int(i)]['mimeType'] = 'image/webp'
    out = bytearray()
    for k, v in enumerate(j['bufferViews']):
        o = v.get('byteOffset', 0); x = new.get(k, b[o:o + v['byteLength']]); out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(x); out += x
    out += b'\0' * (-len(out) % 4); j['buffers'][0]['byteLength'] = len(out); return glb(j, bytes(out))

for f in glob.glob('assets/vrm/*.vrm'):
    put(f[:-4] + '.json', b64(gz(lite_vrm(rd(f), rd('assets/lite/vrm/' + os.path.basename(f)[:-4] + '.bin'))))); os.remove(f)
shutil.rmtree('assets/lite/vrm')
for f in glob.glob('assets/lite/**/*.webp', recursive=True): os.replace(f, f.replace('assets/lite/', 'assets/'))
shutil.rmtree('assets/lite')
for f in glob.glob('assets/mon2/*.bin'):
    w = f[:-4] + '.webp'; put(f[:-4] + '.json', {'bin': b64(gz(rd(f))), 'img': b64(rd(w))}); os.remove(f); os.remove(w)

core = {}  # path the game asks for -> bytes
for f in sorted(p for d in ('anim', 'models', 'nature', 'potion', 'fx', 'audio') for p in glob.glob(f'assets/{d}/**/*', recursive=True) if os.path.isfile(p)):
    if 'audio/bgm' in f: continue  # music is streamed
    if f.endswith('.gltf'):
        js = json.loads(rd(f)); (buf,) = js['buffers']; data = rd(os.path.join(os.path.dirname(f), buf.pop('uri'))); buf['byteLength'] = len(data); core[f] = glb(js, data)
    elif not f.endswith('.bin'): core[f] = rd(f)
    else: assert os.path.exists(f[:-4] + '.gltf'), f
for f in glob.glob('assets/**/*', recursive=True):
    if os.path.isfile(f) and f.split('/')[1] in ('anim', 'models', 'nature', 'potion', 'fx', 'audio') and 'audio/bgm' not in f: os.remove(f)
N = 8; bins = [[0, []] for _ in range(N)]; os.makedirs('assets/pack')
for f, d in sorted(core.items(), key=lambda t: -len(gz(t[1]))): b = min(bins, key=lambda b: b[0]); b[0] += len(gz(d)); b[1].append(f)
packs, files = [], {}
import hashlib
for i, (_, fs) in enumerate(bins):
    o = 0
    for f in fs: files[f] = [i, o, len(core[f])]; o += len(core[f])
    s = b64(gz(b''.join(core[f] for f in fs))); p = f'assets/pack/{hashlib.sha256(s.encode()).hexdigest()[:10]}.json'; put(p, s); packs.append([p, os.path.getsize(p)])
h = open('index.html').read(); tag = '<script type="application/json" id="packs">' + json.dumps({'packs': packs, 'files': files}, separators=(',', ':')) + '</script>'
open('index.html', 'w').write(h.replace('</body>', tag + '\n</body>'))
for r, ds, fs in os.walk('.', topdown=False):
    if not ds and not fs: os.rmdir(r)
a = [os.path.join(r, f) for r, _, fs in os.walk('.') for f in fs]; assert len(a) <= 500, len(a)
print('ok', len(a), 'files', round(sum(map(os.path.getsize, a)) / 1e6, 1), 'MB, first load', round(sum(p[1] for p in packs) / 1e6, 1), 'MB in packs')
