#!/usr/bin/env python3
"""Build assets-library/catalog/*.json from the downloaded files (local/) and the source indexes (tools/.cache/).

usage: python3 tools/build_catalog.py            (run from assets-library/)
The indexes in tools/.cache/ are made by tools/fetch_indexes.py.
"""
import json, os, re, glob, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', '.cache')
CAT = os.path.join(ROOT, 'catalog')
LOCAL = os.path.join(ROOT, 'local')
os.makedirs(CAT, exist_ok=True)


def load(name, default=None):
    p = os.path.join(CACHE, name)
    return json.load(open(p)) if os.path.exists(p) else default


def dump(name, data):
    with open(os.path.join(CAT, name), 'w') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(name, len(data) if hasattr(data, '__len__') else '')


def rel(p):
    return os.path.relpath(p, ROOT).replace(os.sep, '/')


MAPKEY = [
    ('color', r'(color|albedo|basecolor|base_color|diff(use)?|col)\b'),
    ('normal', r'(normalgl|nor_gl|normal|nrm)'),
    ('roughness', r'(rough)'),
    ('metalness', r'(metal)'),
    ('ao', r'(ambientocclusion|\bao\b|occlusion)'),
    ('displacement', r'(displacement|disp|height)'),
    ('opacity', r'(opacity|alpha|mask)'),
    ('emission', r'(emission|emissive)'),
]


def map_kind(fn):
    n = os.path.splitext(fn)[0].lower().replace('-', '_')
    n = re.sub(r'_1k_(jpg|png)', '', n)
    tail = n.split('_')[-1]
    for k, rx in MAPKEY:
        if re.search(rx, tail) or re.search(rx, n.rsplit('_', 1)[-1]):
            return k
    return None


# ---------------------------------------------------------------- textures
acg = load('acg_all.json', [])
local_acg = {}
for d in sorted(glob.glob(os.path.join(LOCAL, 'textures', 'ambientcg', '*'))):
    maps = {}
    for f in sorted(os.listdir(d)):
        k = map_kind(f)
        if k and k not in maps:
            maps[k] = rel(os.path.join(d, f))
    local_acg[os.path.basename(d)] = {'maps': maps, 'thumb': rel(os.path.join(d, 'thumb.jpg'))}

textures, hdris, models = [], [], []
for a in acg:
    t = a['dataType']
    cat = re.sub(r'\d.*', '', a['assetId'])
    thumb = (a.get('previewImage') or {}).get('256-JPG-242424') or (a.get('previewImage') or {}).get('256-PNG', '')
    dls = []
    try:
        for z in a['downloadFolders']['default']['downloadFiletypeCategories']['zip']['downloads']:
            dls.append([z['attribute'], z['size'], z['downloadLink']])
    except (KeyError, TypeError):
        pass
    item = {'src': 'ambientcg', 'id': a['assetId'], 'name': a.get('displayName') or a['assetId'], 'cat': cat,
            'kind': t, 'tags': (a.get('tags') or [])[:12], 'thumb': thumb,
            'page': 'https://ambientcg.com/view?id=' + a['assetId'], 'license': 'CC0', 'author': 'ambientCG (Lennart Demes)',
            'dl': dls}
    if a['assetId'] in local_acg:
        item['local'] = local_acg[a['assetId']]
        item['thumb'] = local_acg[a['assetId']]['thumb']
    if t == 'HDRI':
        hdris.append(item)
    elif t in ('Material', 'Decal', 'Atlas', 'Terrain', 'Substance', 'Brush'):
        textures.append(item)

ph = {k: load('ph_%s.json' % k, {}) for k in ('textures', 'hdris', 'models')}
for kind, lst in (('textures', textures), ('hdris', hdris), ('models', models)):
    for pid, a in sorted(ph[kind].items(), key=lambda kv: -kv[1].get('download_count', 0)):
        lst.append({'src': 'polyhaven', 'id': pid, 'name': a['name'], 'cat': (a.get('category') or '').split('/')[0] or (a.get('categories') or [''])[0],
                    'kind': kind[:-1], 'tags': (a.get('categories') or [])[:10] + (a.get('tags') or [])[:6],
                    'thumb': a.get('thumbnail_url', ''), 'page': 'https://polyhaven.com/a/' + pid, 'license': 'CC0',
                    'author': ', '.join(a.get('authors', {}).keys()), 'max': (a.get('max_resolution') or [0])[0],
                    'stream': True})
        hd = os.path.join(LOCAL, 'hdris', 'polyhaven', pid)
        if kind == 'hdris' and os.path.isdir(hd):
            lst[-1]['local'] = {'file': rel(glob.glob(os.path.join(hd, '*.hdr'))[0]), 'thumb': rel(os.path.join(hd, 'thumb.jpg'))}
            lst[-1]['thumb'] = lst[-1]['local']['thumb']

# local OpenGameArt texture packs (simple image textures)
# (listed in the oga catalog; textures tab shows them via the 2D grid)

# ---------------------------------------------------------------- models
for d in sorted(glob.glob(os.path.join(LOCAL, 'models', 'khronos', '*'))):
    mid = os.path.basename(d)
    md = json.load(open(os.path.join(d, 'metadata.json'))) if os.path.exists(os.path.join(d, 'metadata.json')) else {}
    legal = md.get('legal', [])
    shot = next((rel(p) for p in glob.glob(os.path.join(d, 'screenshot.*'))), '')
    glb = next((rel(p) for p in glob.glob(os.path.join(d, '*.glb'))), '')
    if not shot and glb and os.path.exists(os.path.join(d, '_thumbs', os.path.basename(glb) + '.jpg')):
        shot = rel(os.path.join(d, '_thumbs', os.path.basename(glb) + '.jpg'))
    models.insert(0, {'src': 'khronos', 'id': mid, 'name': mid, 'cat': 'glTF sample', 'kind': 'model', 'tags': md.get('tags', []),
                      'thumb': shot, 'page': 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/' + mid,
                      'license': ' / '.join(sorted(set(l.get('spdx', l.get('license', '')) for l in legal))) or 'see source',
                      'author': ', '.join(sorted(set(l.get('artist', '') for l in legal if l.get('artist')))),
                      'local': {'file': glb}})
have = {m['id'] for m in models if m['src'] == 'khronos'}
KB = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/'
for m in load('khronos.json', []):
    if m['name'] in have or 'glTF-Binary' not in m.get('variants', {}):
        continue
    models.append({'src': 'khronos', 'id': m['name'], 'name': m.get('label', m['name']), 'cat': 'glTF sample', 'kind': 'model',
                   'tags': m.get('tags', []), 'thumb': KB + m['name'] + '/' + m.get('screenshot', 'screenshot/screenshot.jpg'),
                   'page': 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/' + m['name'],
                   'license': 'see source (CC0 / CC-BY 4.0 etc.)', 'author': '',
                   'remote': KB + m['name'] + '/glTF-Binary/' + m['variants']['glTF-Binary']})
for q in load('quaternius.json', []):
    models.append({'src': 'quaternius', 'id': q['id'], 'name': q['title'], 'cat': 'Quaternius pack', 'kind': 'pack', 'tags': [],
                   'thumb': q['img'], 'page': q['page'], 'license': 'CC0', 'author': 'Quaternius', 'linkOnly': True})

dump('textures.json', textures)
dump('hdris.json', hdris)

# ---------------------------------------------------------------- OpenGameArt packs
MEDIA = {'img': ('.png', '.gif', '.jpg', '.jpeg', '.webp', '.svg', '.bmp'),
         'audio': ('.ogg', '.wav', '.mp3', '.flac', '.opus'),
         'model': ('.glb', '.gltf', '.obj', '.fbx', '.dae', '.stl', '.ply'),
         'font': ('.ttf', '.otf', '.woff', '.woff2')}


def media_kind(fn):
    e = os.path.splitext(fn)[1].lower()
    for k, exts in MEDIA.items():
        if e in exts:
            return k
    return None


oga = []
for m in load('oga_meta.json', []):
    item = {'src': 'opengameart', 'id': m['slug'], 'name': m['title'], 'kind': m['type'], 'license': ', '.join(m['license']),
            'author': m['author'], 'thumb': m['preview'], 'page': m['page'],
            'files': [[f['name'], f['size'], f['url']] for f in m['files']]}
    d = os.path.join(LOCAL, 'oga', m['type'], m['slug'])
    if os.path.isdir(d):
        loc = collections.defaultdict(list)
        for base, dirs, fs in os.walk(d):
            dirs[:] = [x for x in dirs if x != '_thumbs']
            for f in sorted(fs):
                k = media_kind(f)
                if k:
                    loc[k].append(rel(os.path.join(base, f)))
        item['local'] = {'dir': rel(d), **{k: sorted(v) for k, v in loc.items()}}
        if m['type'] == '3d' and loc.get('img') and not item['thumb']:
            item['thumb'] = loc['img'][0]
    oga.append(item)
oga.sort(key=lambda x: ('local' not in x, x['kind'], x['name'].lower()))
for it in oga:
    if it['kind'] == '3d' and 'local' in it:
        for f in it['local'].get('model', []):
            if f.lower().endswith(('.glb', '.gltf', '.fbx', '.obj')):
                th = os.path.join(os.path.dirname(f), '_thumbs', os.path.basename(f) + '.jpg')
                models.append({'src': 'opengameart', 'id': it['id'] + ':' + os.path.basename(f), 'name': os.path.splitext(os.path.basename(f))[0],
                               'cat': it['name'], 'kind': 'model', 'tags': [], 'thumb': th if os.path.exists(os.path.join(ROOT, th)) else '', 'page': it['page'],
                               'license': it['license'], 'author': it['author'], 'local': {'file': f}})
dump('oga.json', oga)
dump('models.json', models)

# ---------------------------------------------------------------- icons / fonts / palettes
sets = json.load(open(os.path.join(LOCAL, 'icons', '_sets.json')))
dump('icons.json', [{'prefix': k, **v, 'file': 'local/icons/%s.json' % k} for k, v in sets.items()])

fonts = []
for d in sorted(glob.glob(os.path.join(LOCAL, 'fonts', '*'))):
    mj = os.path.join(d, 'meta.json')
    if os.path.exists(mj):
        m = json.load(open(mj))
        m['css'] = rel(os.path.join(d, 'font.css'))
        fonts.append(m)
fonts.sort(key=lambda f: (not f['category'].startswith('jp'), f['category'], f['family']))
dump('fonts.json', fonts)
dump('palettes.json', load('palettes.json', []))

summary = {
    'textures_local': sum(1 for t in textures if 'local' in t), 'textures_total': len(textures),
    'hdris_total': len(hdris), 'hdris_local': sum(1 for h in hdris if 'local' in h), 'models_local': sum(1 for m in models if 'local' in m), 'models_total': len(models),
    'oga_local': sum(1 for o in oga if 'local' in o), 'oga_total': len(oga),
    'icons_total': sum(v.get('total') or 0 for v in sets.values()), 'icon_sets': len(sets),
    'fonts_total': len(fonts), 'palettes_total': len(load('palettes.json', [])),
}
dump('summary.json', summary)
print(summary)

# ---------------------------------------------------------------- CREDITS.md (for attribution)
L = ['# クレジット / ライセンス一覧 (収録素材)', '',
     'このフォルダに実ファイルとして入っている素材の作者とライセンスです。',
     'CC-BY / OGA-BY / CC-BY-SA の素材をゲームやアプリで使うときは、該当行を「クレジット」画面やストアの説明に載せてください。',
     'CC0 はクレジット不要ですが、書いておくと親切です。', '',
     '## PBR テクスチャ — ambientCG (CC0)', '',
     f'{summary["textures_local"]} セット。 https://ambientcg.com (Lennart Demes) — CC0 1.0', '',
     '## HDRI — Poly Haven (CC0)', '', f'{summary["hdris_local"]} 個 (1K .hdr)。 https://polyhaven.com — CC0 1.0', '',
     '## 3D モデル — Khronos glTF Sample Assets', '']
for m in models:
    if m['src'] == 'khronos' and m.get('local'):
        L.append(f"- {m['name']} — {m['author'] or '?'} — {m['license']} — {m['page']}")
L += ['', '## OpenGameArt.org のパック', '', '| 素材 | 作者 | ライセンス | 配布元 |', '|---|---|---|---|']
for o in oga:
    if 'local' in o:
        L.append(f"| {o['name'].replace('|', '/')} | {o['author'] or '?'} | {o['license']} | {o['page']} |")
L += ['', '## アイコン (Iconify 形式 JSON)', '', '| セット | 作者 | ライセンス |', '|---|---|---|']
for k, v in sets.items():
    L.append(f"| {v['name']} (`{k}`) | {v.get('author', {}).get('name', '')} | {v.get('license', {}).get('title', '')} |")
L += ['', '## フォント (Fontsource 経由の Google Fonts)', '', '| フォント | ライセンス |', '|---|---|']
for f in fonts:
    L.append(f"| {f['family']} | {f['license']} |")
L += ['', '## その他', '', '- カラーパレット: Lospec Palette List (https://lospec.com/palette-list) — 各パレットの作者は Lospec のページ参照',
      '- プレビュー表示: three.js (MIT)', '']
open(os.path.join(ROOT, 'CREDITS.md'), 'w').write('\n'.join(L))
print('CREDITS.md')
