import re, glob, sys, os
# Subset M PLUS Rounded 1c and Kaisei Decol (from @fontsource) to the characters used in src/ + index.html.
# usage: python3 tools/subset-fonts.py <project root> <out dir>   (needs: pip install fonttools brotli)
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger
root = sys.argv[1]; out = sys.argv[2]
txt = ''
for f in glob.glob(root + '/src/**/*.ts', recursive=True) + [root + '/index.html', root + '/src/style.css']:
    txt += open(f, encoding='utf8').read()
need = set(ord(c) for c in txt if ord(c) > 0x7e) | set(range(0x20, 0x7f)) | {0x3000, 0x30fc, 0xff01, 0xff1f}
print('chars', len(need))
def ranges(s):
    r = []
    for part in s.split(','):
        part = part.strip().replace('U+', '')
        if '-' in part: a, b = part.split('-'); r.append((int(a, 16), int(b, 16)))
        elif '?' in part: r.append((int(part.replace('?', '0'), 16), int(part.replace('?', 'F'), 16)))
        else: r.append((int(part, 16), int(part, 16)))
    return r
os.makedirs(out, exist_ok=True)
# Kaisei Decol is only used in the gacha: rarity, names, titles and lines of characters and skills, banner names
deco = set(range(0x20, 0x7f)) | {ord(c) for f in ('meta', 'data') for m in re.findall(r"(?:name|title|line): '([^']*)'", open(f'{root}/src/game/{f}.ts', encoding='utf8').read()) for c in m} | {ord(c) for c in 'スキルおためし凸！「」ー・+星暁の英雄たち界秘術0123456789'}
# Reggae One: names of the signature skills
sig = {ord(c) for m in re.findall(r": S\('([^']*)'", open(f'{root}/src/game/sigdata.ts', encoding='utf8').read()) for c in m}
for fam, stem, w, need in [('m-plus-rounded-1c', 'mplusr', w, need) for w in ('500', '700', '800', '900')] + [('kaisei-decol', 'kaisei', '700', deco), ('reggae-one', 'reggae', '400', sig)]:
    fdir = root + '/node_modules/@fontsource/' + fam
    css = open(f'{fdir}/{w}.css').read()
    parts = []
    for blk in re.findall(r'@font-face\s*{(.*?)}', css, re.S):
        url = re.search(r"url\(\./files/([^)]+\.woff2)\)", blk).group(1)
        ur = re.search(r'unicode-range:\s*([^;]+);', blk).group(1)
        rs = ranges(ur); mine = {c for c in need if any(a <= c <= b for a, b in rs)}
        if not mine: continue
        fpath = f'{fdir}/files/{url}'
        f = TTFont(fpath); f.flavor = None
        opt = subset.Options(); opt.layout_features = ['*']; opt.notdef_outline = True; opt.name_IDs = ['*']
        sub = subset.Subsetter(opt); sub.populate(unicodes=mine); sub.subset(f)
        p = f'{out}/_{w}_{len(parts)}.ttf'; f.save(p); parts.append(p)
    print(w, len(parts))
    m = Merger().merge(parts)
    m.flavor = 'woff2'; m.save(f'{out}/{stem}-{w}.woff2')
    for p in parts: os.remove(p)
    print(w, os.path.getsize(f'{out}/{stem}-{w}.woff2'))
