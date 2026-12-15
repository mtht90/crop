"""Download a size-capped selection of OpenGameArt packs, extract archives, write license notes."""
import json, os, sys, zipfile, urllib.request, concurrent.futures as cf, re, shutil, time

meta = json.load(open(sys.argv[1]))
OUT = sys.argv[2]
PER = {'2d': 15e6, 'sfx': 15e6, 'music': 12e6, '3d': 10e6, 'texture': 8e6}
BUDGET = {'2d': 110e6, 'sfx': 60e6, 'music': 70e6, '3d': 25e6, 'texture': 25e6}
OK_EXT = {'.png', '.gif', '.jpg', '.jpeg', '.webp', '.svg', '.bmp', '.tga',
          '.ogg', '.wav', '.mp3', '.flac', '.opus',
          '.glb', '.gltf', '.bin', '.obj', '.mtl', '.fbx', '.dae', '.blend', '.stl', '.ply',
          '.ttf', '.otf', '.woff', '.woff2', '.txt', '.md', '.json', '.tmx', '.tsx', '.xml', '.atlas', '.fnt', '.pdf', '.ase', '.aseprite', '.psd', '.xcf', '.kra'}

def permissive(lics):
    return any(not l.startswith(('GPL', 'LGPL')) for l in lics)

def rank(m):
    l = m['license']
    return 0 if 'CC0' in l else 1 if any(x.startswith(('CC-BY 3', 'CC-BY 4', 'OGA-BY')) for x in l) else 2

def size(m):
    return sum(f['size'] for f in m['files'] if isinstance(f['size'], int))

chosen, used = [], {k: 0 for k in BUDGET}
order = sorted(range(len(meta)), key=lambda i: (rank(meta[i]), i))
for i in order:
    m = meta[i]
    s = size(m)
    if not m['files'] or not permissive(m['license']) or s == 0 or s > PER[m['type']]:
        continue
    if used[m['type']] + s > BUDGET[m['type']]:
        continue
    used[m['type']] += s
    chosen.append(m)
print({k: round(v / 1e6) for k, v in used.items()}, len(chosen), file=sys.stderr)

def safe(p):
    p = p.replace('\\', '/')
    parts = [x for x in p.split('/') if x not in ('', '.', '..') and not x.startswith('__MACOSX') and not x.startswith('._')]
    return '/'.join(parts)

def dl(m):
    d = os.path.join(OUT, m['type'], m['slug'])
    if os.path.exists(os.path.join(d, 'LICENSE.txt')):
        return m['slug'], 'skip'
    os.makedirs(d, exist_ok=True)
    for f in m['files']:
        name = os.path.basename(f['name'])
        tmp = os.path.join(d, '.dl_' + name)
        for k in range(3):
            try:
                req = urllib.request.Request(f['url'], headers={'User-Agent': 'asset-catalog-script/1.0'})
                with urllib.request.urlopen(req, timeout=120) as r, open(tmp, 'wb') as o:
                    shutil.copyfileobj(r, o)
                break
            except Exception:
                time.sleep(3)
        else:
            continue
        ext = os.path.splitext(name)[1].lower()
        if ext == '.zip':
            try:
                with zipfile.ZipFile(tmp) as z:
                    for zi in z.infolist():
                        if zi.is_dir():
                            continue
                        rel = safe(zi.filename)
                        if not rel or os.path.splitext(rel)[1].lower() not in OK_EXT:
                            continue
                        dst = os.path.join(d, rel)
                        os.makedirs(os.path.dirname(dst), exist_ok=True)
                        with z.open(zi) as src, open(dst, 'wb') as o:
                            shutil.copyfileobj(src, o)
            except zipfile.BadZipFile:
                pass
            os.remove(tmp)
        elif ext in OK_EXT:
            os.replace(tmp, os.path.join(d, name))
        else:
            os.remove(tmp)  # rar/7z etc: keep link only
    with open(os.path.join(d, 'LICENSE.txt'), 'w') as o:
        o.write(f"Title: {m['title']}\nAuthor: {m['author']}\nLicense: {', '.join(m['license'])}\nSource: {m['page']}\n\n"
                "Downloaded from OpenGameArt.org. Follow the license above (credit the author for CC-BY / OGA-BY; share-alike for CC-BY-SA).\n")
    return m['slug'], 'ok'

with cf.ThreadPoolExecutor(5) as ex:
    for s, st in ex.map(dl, chosen):
        print(st, s, flush=True)
json.dump([m['slug'] for m in chosen], open(os.path.join(OUT, '_chosen.json'), 'w'))
