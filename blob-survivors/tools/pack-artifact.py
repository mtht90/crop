"""Make a copy of dist/ for a static artifact host: only file types it serves, few files (a page may hold 512) and small ones.
Data is gzip + base64 inside JSON, listed in index.html; every name carries a hash of its content.
- small files share packs of up to 350 KB, grouped by when the game asks for them (loadFirst / loadRest in src/core/assets.ts)
- one file per avatar, with the half-size images, one per monster (mesh + picture) and one per weapon
- effect and nature textures are the half-size set (public/assets/lite)
src/core/files.ts reads these when built with VITE_PACKED=1.  usage: python3 tools/pack-artifact.py dist dist-artifact"""
import base64, glob, gzip, hashlib, json, os, re, shutil, struct, sys

src, dst = sys.argv[1], sys.argv[2]
shutil.rmtree(dst, ignore_errors=True); shutil.copytree(src, dst); os.chdir(dst)
rd = lambda p: open(p, 'rb').read()
gz = lambda b: gzip.compress(b, 9, mtime=0)
b64 = lambda b: base64.b64encode(b).decode()
def put(stem, o):
    t = json.dumps(o, separators=(',', ':')); p = f'{stem}.{hashlib.sha256(t.encode()).hexdigest()[:8]}.json'; open(p, 'w').write(t); return [p, len(t)]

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

single = {}
for f in sorted(glob.glob('assets/vrm/*.vrm')):
    single[f] = put(f[:-4], b64(gz(lite_vrm(rd(f), rd('assets/lite/vrm/' + os.path.basename(f)[:-4] + '.bin'))))); os.remove(f)
shutil.rmtree('assets/lite/vrm')
for f in glob.glob('assets/lite/**/*.webp', recursive=True): os.replace(f, f.replace('assets/lite/', 'assets/'))
shutil.rmtree('assets/lite')
for f in glob.glob('assets/mon2/*.bin') + ['assets/dungeon/kit.bin']:
    w = f[:-4] + '.webp'; single[f[:-4]] = put(f[:-4], {'bin': b64(gz(rd(f))), 'img': b64(rd(w))}); os.remove(f); os.remove(w)

for f in sorted(glob.glob('assets/arms/*')):  # weapons, one file each, and their pictures
    single[f] = put(os.path.splitext(f)[0], b64(gz(rd(f)))); os.remove(f)

core = {}  # path the game asks for -> bytes
for f in sorted(p for d in ('anim', 'models', 'nature', 'potion', 'fx', 'audio') for p in glob.glob(f'assets/{d}/**/*', recursive=True) if os.path.isfile(p)):
    if 'audio/bgm' in f or f.endswith('_Normal.webp'): continue  # music is streamed; plants are drawn without normal maps
    if f.endswith('.gltf'):
        js = json.loads(rd(f)); [m.pop('normalTexture', None) for m in js.get('materials', [])]; (buf,) = js['buffers']; data = rd(os.path.join(os.path.dirname(f), buf.pop('uri'))); buf['byteLength'] = len(data); core[f] = glb(js, data)
    elif not f.endswith('.bin'): core[f] = rd(f)
    else: assert os.path.exists(f[:-4] + '.gltf'), f
for f in glob.glob('assets/**/*', recursive=True):
    if os.path.isfile(f) and f.split('/')[1] in ('anim', 'models', 'nature', 'potion', 'fx', 'audio') and 'audio/bgm' not in f: os.remove(f)
TREE = r'nature/(CommonTree|TwistedTree|Pine|Bark_TwistedTree|Leaves_TwistedTree|Leaf_Pine)'
GROUPS = [r'models/|anim/|fx/particles\.json|fx/splats', rf'(?!{TREE})nature/', r'nature/CommonTree', r'fx/(particles|spark_\d+)\.webp',
          r'audio/', r'fx/|potion/(Red|normal)', r'nature/(TwistedTree|Bark_TwistedTree\.|Leaves_TwistedTree)', r'nature/(Pine|Leaf_Pine)']
# every flipbook is a pack of its own (tones, glow, outline), so that exactly the ones in use can come first
fx_of = lambda f: m[1] if (m := re.match(r'assets/fx/(?:cel|soft|line)/(\w+)\.', f)) else ''
packs, files = [], {}; kind = ''; os.makedirs('assets/pack')
code = open(glob.glob('assets/index-*.js')[0]).read(); names = set(re.findall(r'[A-Za-z_0-9]+', code)); left = dict(core)
for g in GROUPS:
    fs = sorted((f for f in left if re.match('assets/(' + g + ')', f)), key=fx_of); cur, size = [], 0
    def flush():
        global cur, size
        if not cur: return
        o = 0
        for f in cur: files[f] = [len(packs), o, len(core[f])]; o += len(core[f])
        packs.append(put(f'assets/pack/{len(packs):02d}', b64(gz(b''.join(core[f] for f in cur))))); cur, size = [], 0
    for f in fs:
        del left[f]
        if f.startswith('assets/models/') and os.path.basename(f)[:-4] not in names: continue  # model the game no longer uses
        n = len(gz(core[f]))
        k = fx_of(f)
        if size + n > 350e3 or k != kind: flush()
        kind = k
        cur.append(f); size += n
    flush()
print('left out:', *sorted(os.path.basename(f) for f in left))
h = open('index.html').read(); tag = '<script type="application/json" id="packs">' + json.dumps({'packs': packs, 'files': files, 'single': single}, separators=(',', ':')) + '</script>'
open('index.html', 'w').write(h.replace('</body>', tag + '\n</body>'))
for r, ds, fs in os.walk('.', topdown=False):
    if not ds and not fs: os.rmdir(r)
a = [os.path.join(r, f) for r, _, fs in os.walk('.') for f in fs]; assert len(a) <= 500, len(a)
print('ok', len(a), 'files', round(sum(map(os.path.getsize, a)) / 1e6, 1), 'MB; packs (KB):', *[p[1] // 1000 for p in packs])
