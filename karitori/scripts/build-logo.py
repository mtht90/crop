"""ロゴの文字を形(パス)に変えて public/logo.svg を作る: python3 scripts/build-logo.py design/logo/logo-text.svg
元の絵は design/logo/index.html の「Crop 'Til You Drop / Lilita One / にんじん色」。書体は Lilita One(SIL OFL 1.1)"""
import re, subprocess, sys
import xml.etree.ElementTree as E
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.misc.transform import Transform
import math
css = subprocess.run(['curl', '-sf', 'https://fonts.googleapis.com/css2?family=Lilita+One'], capture_output=True, text=True, check=True).stdout
subprocess.run(['curl', '-sf', '-o', '/tmp/lilita.ttf', re.search(r'https://[^)]*\.ttf', css).group(0)], check=True)
f = TTFont('/tmp/lilita.ttf'); cmap, gs, em = f.getBestCmap(), f.getGlyphSet(), f['head'].unitsPerEm
N = '{http://www.w3.org/2000/svg}'; E.register_namespace('', N[1:-1]); t = E.parse(sys.argv[1]); r = t.getroot(); defs = E.Element(N + 'defs'); seen = {}
def outline(e):
    s = float(e.get('font-size')) / em; X, Y, R = ([float(v) for v in e.get(k).split()] for k in ('x', 'y', 'rotate')); d = ''; i = 0
    for part, hide in [(e.text, 0)] + [q for c in e for q in ((c.text, 1), (c.tail, 0))]:
        for ch in part or '':
            if not hide and ch != ' ':
                p = SVGPathPen(gs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')); gs[cmap[ord(ch)]].draw(TransformPen(p, Transform().translate(X[i], Y[i]).rotate(math.radians(R[i])).scale(s, -s))); d += p.getCommands()
            i += 1
    return d
for g in list(r.iter()):
    for n, c in enumerate(list(g)):
        if c.tag != N + 'text': continue
        d = outline(c)
        if d not in seen: seen[d] = f't{len(seen)}'; defs.append(E.Element(N + 'path', id=seen[d], d=d))
        g.remove(c); g.insert(n, E.Element(N + 'use', href='#' + seen[d]))
for g in r.iter():
    for k in ('font-family', 'font-weight', '{http://www.w3.org/XML/1998/namespace}space', 'aria-hidden'): g.attrib.pop(k, None)
r.insert(0, defs); r.attrib.pop('preserveAspectRatio', None); t.write('public/logo.svg', encoding='unicode'); print(len(open('public/logo.svg').read()), 'バイト', r.get('viewBox'))
