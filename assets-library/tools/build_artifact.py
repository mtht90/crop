#!/usr/bin/env python3
"""Build a self-contained copy of the gallery for hosting as a claude.ai artifact.

usage: python3 tools/build_artifact.py OUT_DIR
Artifacts can only load their own files (no Poly Haven / CDN thumbnails), so this keeps only the items
stored in local/, packs their files into bundles/*.bin (+ bundles/index.json, read by js/assets.js),
gzips the icon JSON, converts audio to MP3, and uses Google Fonts / jsDelivr for fonts and three.js.
"""
import json, os, sys, shutil, gzip, base64, subprocess, re, collections, hashlib, tempfile, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.abspath(sys.argv[1])
THREE = '0.187.0'
MAX_BUNDLE = 20e6
PACK_IMG_CAP = 1.5e6    # bytes of images per 2D pack
TEX_PX = 512             # texture maps are downscaled to this (artifact total limit is 256 MiB)
MODEL_MAX = 4e6          # skip bigger glb files
HDRI_MAX = 8
PACK_AUD_CAP = 8       # audio files per pack
MIME = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
        '.svg': 'image/svg+xml', '.bmp': 'image/bmp', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream',
        '.mp3': 'audio/mpeg', '.json': 'application/json'}

if os.path.exists(OUT):
    shutil.rmtree(OUT)
os.makedirs(os.path.join(OUT, 'bundles'))
os.makedirs(os.path.join(OUT, 'catalog'))
os.makedirs(os.path.join(OUT, 'js'))
TMP = tempfile.mkdtemp()
cat = lambda n: json.load(open(os.path.join(ROOT, 'catalog', n)))
index = {'files': {}, 'gz': {}}


class Bundler:
    def __init__(self, prefix):
        self.prefix, self.n, self.f, self.size = prefix, 0, None, 0

    def _open(self):
        self.n += 1
        self.name = f'{self.prefix}-{self.n:02d}.bin'
        self.f = open(os.path.join(OUT, 'bundles', self.name), 'wb')
        self.size = 0

    def add(self, key, path=None, data=None):
        if key in index['files']:
            return
        if data is None:
            data = open(os.path.join(ROOT, path), 'rb').read()
        if self.f is None or (self.size and self.size + len(data) > MAX_BUNDLE):
            self.close()
            self._open()
        index['files'][key] = [self.name, self.size, len(data), MIME.get(os.path.splitext(key)[1].lower(), 'application/octet-stream')]
        self.f.write(data)
        self.size += len(data)

    def close(self):
        if self.f:
            self.f.close()
            self.f = None

    def split(self):  # start a new bundle at the next add
        self.close()


# ---------- textures: thumbs in one bundle, maps in bundles of ~8 sets
tex = [t for t in cat('textures.json') if 'local' in t]
b = Bundler('thumbs-tex')
for t in tex:
    b.add(t['local']['thumb'], t['local']['thumb'])
b.close()
b = Bundler('tex')
for i, t in enumerate(tex):
    if i % 8 == 0:
        b.split()
    for p in t['local']['maps'].values():
        r = subprocess.run(['convert', os.path.join(ROOT, p), '-resize', f'{TEX_PX}x{TEX_PX}>', '-strip', '-quality', '80', '-'], capture_output=True)
        b.add(p, data=r.stdout)
b.close()

# ---------- HDRIs
hd = [h for h in cat('hdris.json') if 'local' in h][:HDRI_MAX]
b = Bundler('hdri')
for h in hd:
    b.add(h['local']['thumb'], h['local']['thumb'])
for h in hd:
    b.split()
    b.add(h['local']['file'], h['local']['file'])
b.close()

# ---------- models: glb only (self-contained); thumbs in one bundle, files grouped by pack
models = [m for m in cat('models.json') if m.get('local') and m['local']['file'].lower().endswith('.glb') and os.path.getsize(os.path.join(ROOT, m['local']['file'])) <= MODEL_MAX]
b = Bundler('thumbs-3d')
for m in models:
    if m['thumb']:
        b.add(m['thumb'], m['thumb'])
b.close()
b = Bundler('3d')
last = None
for m in models:
    if m['cat'] != last or m['src'] == 'khronos':
        b.split()
        last = m['cat']
    b.add(m['local']['file'], m['local']['file'])
b.close()

# ---------- OpenGameArt packs
UA = {'User-Agent': 'asset-catalog-script/1.0'}
oga = [o for o in cat('oga.json') if 'local' in o]
covers = Bundler('covers')
packs = Bundler('pack')
for o in oga:
    L = o['local']
    # cover: the OpenGameArt preview image, stored locally
    if o['thumb'].startswith('http'):
        key = L['dir'] + '/_cover' + os.path.splitext(o['thumb'])[1].lower()
        try:
            data = urllib.request.urlopen(urllib.request.Request(o['thumb'], headers=UA), timeout=40).read()
            covers.add(key, data=data)
            o['thumb'] = key
        except Exception:
            o['thumb'] = ''
    packs.split()
    if L.get('img'):
        keep, used = [], 0
        for p in L['img']:
            s = os.path.getsize(os.path.join(ROOT, p))
            if used + s > PACK_IMG_CAP:
                continue
            used += s
            keep.append(p)
            packs.add(p, p)
        o['bundled_img'] = f'{len(keep)} / {len(L["img"])}'
        L['img'] = keep
        if not o['thumb'] and keep:
            o['thumb'] = keep[0]
    if L.get('audio'):
        keep = []
        for p in L['audio'][:PACK_AUD_CAP]:
            mp3 = os.path.splitext(p)[0] + '.mp3'
            src = os.path.join(ROOT, p)
            if p.lower().endswith('.mp3'):
                data = open(src, 'rb').read()
            else:
                dst = os.path.join(TMP, hashlib.md5(p.encode()).hexdigest() + '.mp3')
                r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-codec:a', 'libmp3lame', '-b:a', '80k', dst])
                if r.returncode or not os.path.exists(dst):
                    continue
                data = open(dst, 'rb').read()
            packs.add(mp3, data=data)
            keep.append(mp3)
        o['bundled_audio'] = f'{len(keep)} / {len(L["audio"])}'
        L['audio'] = keep
    L['model'] = [p for p in L.get('model', []) if p in index['files']]
    L.pop('font', None)
covers.close()
packs.close()

# ---------- icons: gzip each set
for s in cat('icons.json'):
    src = os.path.join(ROOT, s['file'])
    dst = 'bundles/icons-' + s['prefix'] + '.gz.b64.txt'
    with open(src, 'rb') as f:
        gz = gzip.compress(json.dumps(json.load(f), separators=(',', ':')).encode(), 9)
    open(os.path.join(OUT, dst), 'wb').write(base64.b64encode(gz))
    index['gz'][s['file']] = dst

# ---------- catalogs (only what is bundled)
fonts = cat('fonts.json')
for f in fonts:
    fam = f['family'].replace(' ', '+')
    f['css'] = f'https://fonts.googleapis.com/css2?family={fam}:wght@{";".join(sorted(f["weights"], key=int))}&display=swap'
dump = lambda n, d: json.dump(d, open(os.path.join(OUT, 'catalog', n), 'w'), ensure_ascii=False, separators=(',', ':'))
dump('textures.json', tex)
dump('hdris.json', hd)
dump('models.json', models)
dump('oga.json', oga)
dump('icons.json', cat('icons.json'))
dump('fonts.json', fonts)
dump('palettes.json', cat('palettes.json'))
dump('sources.json', cat('sources.json'))
sm = cat('summary.json')
sm.update({'textures_total': len(tex), 'textures_local': len(tex), 'hdris_total': len(hd), 'models_total': len(models), 'models_local': len(models),
           'oga_total': len(oga), 'oga_local': len(oga)})
dump('summary.json', sm)
# artifacts only serve known file types: store each bundle as base64 text
for f in os.listdir(os.path.join(OUT, 'bundles')):
    if f.endswith('.bin'):
        p = os.path.join(OUT, 'bundles', f)
        open(p[:-4] + '.b64.txt', 'wb').write(base64.b64encode(open(p, 'rb').read()))
        os.remove(p)
for v in index['files'].values():
    v[0] = v[0][:-4] + '.b64.txt'
json.dump(index, open(os.path.join(OUT, 'bundles', 'index.json'), 'w'), separators=(',', ':'))

# ---------- page
for f in ('app.js', 'viewer3d.js', 'assets.js'):
    shutil.copy(os.path.join(ROOT, 'js', f), os.path.join(OUT, 'js', f))
shutil.copy(os.path.join(ROOT, 'style.css'), os.path.join(OUT, 'style.css'))
html = open(os.path.join(ROOT, 'index.html')).read()
html = html.replace('<link rel="stylesheet" href="local/fonts/noto-sans-jp/font.css">',
                    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap">')
html = html.replace('"./vendor/three/three.module.js"', f'"https://cdn.jsdelivr.net/npm/three@{THREE}/build/three.module.js"')
html = html.replace('"./vendor/three/addons/"', f'"https://cdn.jsdelivr.net/npm/three@{THREE}/examples/jsm/"')
html = html.replace('<title>', '<script>window.ASSET_BUNDLES = true;</script>\n<title>', 1)
html = html.replace('</title>', '</title>\n<meta name="claude:search" content="ゲーム・アプリ用の無料素材ライブラリ。PBRテクスチャ、HDRI、3Dモデル、ドット絵・スプライト、効果音・BGM、アイコン、フォント、カラーパレットをタブで切り替えて検索し、3Dビューアや再生ボタンでその場でプレビューできる。素材集、アセットブラウザ、テクスチャビューア。">', 1)
html = html.replace('<span class="stats" id="stats"></span>', '<span class="stats" id="stats"></span><span class="stats">— リポジトリ assets-library の収録素材版(ダウンロードは各配布元/リポジトリから)</span>')
open(os.path.join(OUT, 'index.html'), 'w').write(html)
shutil.rmtree(TMP)

tot = collections.Counter()
for r, _, fs in os.walk(OUT):
    for f in fs:
        tot['files'] += 1
        tot['bytes'] += os.path.getsize(os.path.join(r, f))
print(dict(tot), {k: v for k, v in sm.items()})
