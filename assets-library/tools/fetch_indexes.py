#!/usr/bin/env python3
"""Re-download the source indexes into tools/.cache/ (then run build_catalog.py).

usage: python3 tools/fetch_indexes.py            (run from assets-library/)
Fetches: ambientCG (all), Poly Haven (textures/hdris/models), Khronos glTF samples,
Quaternius pack list, Lospec palettes (top 400). OpenGameArt is slower: run
  tools/oga_list.sh > tools/.cache/oga_list.txt && python3 tools/oga_meta.py tools/.cache/oga_list.txt tools/.cache/oga_meta.json
"""
import json, os, re, html, urllib.request, concurrent.futures as cf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', '.cache')
os.makedirs(CACHE, exist_ok=True)
UA = {'User-Agent': 'asset-catalog-script/1.0'}


def get(url, as_json=True):
    data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
    return json.loads(data) if as_json else data.decode('utf-8', 'replace')


def save(name, data):
    json.dump(data, open(os.path.join(CACHE, name), 'w'), ensure_ascii=False)
    print(name, len(data))


# ambientCG
acg, off = [], 0
while True:
    d = get('https://ambientcg.com/api/v2/full_json?type=Material,Atlas,Decal,Terrain,Substance,HDRI,3DModel,Brush'
            f'&limit=250&offset={off}&sort=Popular&include=downloadData,previewData,tagData,displayData,mapData')
    acg += d['foundAssets']
    off += 250
    if not d['foundAssets'] or off >= d.get('numberOfResults', 0):
        break
save('acg_all.json', acg)

# Poly Haven
for t in ('textures', 'hdris', 'models'):
    save(f'ph_{t}.json', get(f'https://api.polyhaven.com/assets?t={t}'))

# Khronos
save('khronos.json', get('https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/model-index.json'))

# Quaternius
idx = get('https://quaternius.com/', False)
packs = sorted(set(re.findall(r'href="/packs/([^"]+)\.html"', idx)))


def q(p):
    try:
        h = get(f'https://quaternius.com/packs/{p}.html', False)
    except Exception:
        return None
    t = re.search(r'<title>(.*?)</title>', h, re.S)
    img = re.findall(r'/assets/images/fullres/[^"]+', h)
    return {'id': p, 'title': html.unescape(t.group(1)).strip() if t else p,
            'img': 'https://quaternius.com' + img[0] if img else '', 'page': f'https://quaternius.com/packs/{p}.html'}


with cf.ThreadPoolExecutor(6) as ex:
    save('quaternius.json', [x for x in ex.map(q, packs) if x])

# Lospec palettes


def pal(page):
    try:
        return get(f'https://lospec.com/palette-list/load?colorNumberFilterType=any&page={page}&tag=&sortingType=downloads')['palettes']
    except Exception:
        return []


out = []
with cf.ThreadPoolExecutor(4) as ex:
    for r in ex.map(pal, range(40)):
        out += r
save('palettes.json', [{'name': p.get('title') or p['slug'], 'slug': p['slug'], 'colors': p['colors'], 'tags': p.get('tags', [])[:6],
                        'likes': p.get('likes'), 'author': (p.get('user') or {}).get('name', '') if isinstance(p.get('user'), dict) else ''} for p in out])
