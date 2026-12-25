"""script/glyphs.py → fonts/*.ttf, *.woff2, site/glyphs.js   使い方: python3 script/build_font.py"""
import json, math, os, sys
import numpy as np
from shapely.geometry import Point, MultiPoint, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glyphs as D
G = D.G
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = 360                      # 潮線の高さ
ASC, DESC = 980, -220
WEIGHTS = {'Regular': (400, 34, 66), 'Bold': (700, 56, 108)}   # 横画 / 縦画の太さ
EXT = 14                     # 隣の字へのかぶせ

def spline(pts, kind, step=7):
    """向心 Catmull-Rom。line は両端を水平に"""
    P = [np.array(p, float) for p in pts]
    a = P[0] * 2 - P[1]; b = P[-1] * 2 - P[-2]
    if kind == 'line':
        if abs(P[0][1]) < 1e-6 and P[0][0] == 0: a = P[0] - np.array([abs(P[1][0] - P[0][0]), 0])
        if abs(P[-1][1]) < 1e-6: b = P[-1] + np.array([abs(P[-1][0] - P[-2][0]), 0])
    Q = [a] + P + [b]; out = []
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i-1:i+3]
        t0 = 0; t1 = t0 + math.sqrt(np.linalg.norm(p1-p0)); t2 = t1 + math.sqrt(np.linalg.norm(p2-p1)); t3 = t2 + math.sqrt(np.linalg.norm(p3-p2))
        n = max(4, int(np.linalg.norm(p2-p1) / step))
        for t in np.linspace(t1, t2, n, endpoint=False):
            A1 = (t1-t)/(t1-t0)*p0 + (t-t0)/(t1-t0)*p1; A2 = (t2-t)/(t2-t1)*p1 + (t-t1)/(t2-t1)*p2; A3 = (t3-t)/(t3-t2)*p2 + (t-t2)/(t3-t2)*p3
            B1 = (t2-t)/(t2-t0)*A1 + (t-t0)/(t2-t0)*A2; B2 = (t3-t)/(t3-t1)*A2 + (t-t1)/(t3-t1)*A3
            out.append((t2-t)/(t2-t1)*B1 + (t-t1)/(t2-t1)*B2)
    out.append(P[-1]); return smooth(np.array(out), kind)

def smooth(c, kind, step=5, sig=24):
    '''等間隔に打ちなおし、ガウスで角をとる(端点は動かさない)'''
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; n = max(8, int(L[-1] / step)); s = np.linspace(0, L[-1], n)
    c = np.c_[np.interp(s, L, c[:, 0]), np.interp(s, L, c[:, 1])]
    r = min(int(sig * 3 / step), n - 1); k = np.exp(-.5 * (np.arange(-r, r + 1) * step / sig) ** 2); k /= k.sum()
    pad = np.r_[2 * c[0] - c[r:0:-1], c, 2 * c[-1] - c[-2:-r-2:-1]]   # 点対称に延ばす = 端点と向きを保つ
    return np.c_[np.convolve(pad[:, 0], k, 'valid'), np.convolve(pad[:, 1], k, 'valid')]

def root(pts, hor, ver, o):
    '''潮線から出る線の根元を、線の太さの中に収める'''
    p = list(pts)
    for i, j, t in ((0, 1, o.get('t0', 1)), (-1, -2, o.get('t1', 1))):
        if abs(p[i][1]) <= 6 and abs(p[j][1]) > 30 and p[i][0] > 0: p[i] = (p[i][0], math.copysign(max(0, ver * t * o.get('k', 1) / 2 - hor / 2 + 1), p[j][1]))
    return p

def widths(c, kind, o, hor, ver):
    d = np.gradient(c, axis=0); ang = np.arctan2(d[:, 1], d[:, 0])
    # 棒を寝かせた向き(ペン角 18度)。横は細く、縦は太い
    w = hor + (ver - hor) * np.abs(np.sin(ang - math.radians(10))) ** 1.15
    if kind == 'line':   # つなぎ目は必ず同じ太さ
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
        for end, dist in ((c[0], L), (c[-1], L[-1] - L)):
            if abs(end[1]) > 50: w = w * (.5 + .5 * np.clip(dist / 170, 0, 1))   # i の頂: 細く抜く
            if abs(end[1]) < 1e-6: k = np.clip(dist / 60, 0, 1); k = k*k*(3-2*k); w = hor*(1-k) + w*k
    k = np.ones(9) / 9; w = np.convolve(np.pad(w, 4, 'edge'), k, 'valid')
    if kind == 'pen':
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; s = L / L[-1]
        t0, t1 = o.get('t0', 1), o.get('t1', 1)
        a = np.clip(s / .3, 0, 1); b = np.clip((1 - s) / .45, 0, 1)
        w = w * (t0 + (1 - t0) * np.sin(a * math.pi / 2)) * (t1 + (1 - t1) * np.sin(b * math.pi / 2))
    return w * o.get('k', 1)

def brush(c, w):
    parts = []
    for i in range(len(c) - 1):
        a = Point(c[i]).buffer(w[i] / 2, 10); b = Point(c[i+1]).buffer(w[i+1] / 2, 10)
        parts.append(a.union(b).convex_hull)
    return unary_union(parts)

def draw(gl, hor, ver):
    bold = hor > 45   # kb: 太字だけの太さの倍率
    shapes, centers = [], []
    for kind, pts, o in gl['strokes']:
        if bold and 'kb' in o: o = {**o, 'k': o['kb']}
        c = spline(root(pts, hor, ver, o) if kind == 'pen' and gl.get('join', True) else pts, kind); w = widths(c, kind, o, hor, ver); shapes.append(brush(c, w)); centers.append((c, w))
    u = unary_union(shapes)
    if gl.get('join', True):   # 左右へ少しかぶせる
        W = gl['w']; e = [Polygon([(-EXT, -hor/2), (2, -hor/2), (2, hor/2), (-EXT, hor/2)]), Polygon([(W-2, -hor/2), (W+EXT, -hor/2), (W+EXT, hor/2), (W-2, hor/2)])]
        if gl.get('nol'): e = e[1:]
        if gl.get('nor'): e = e[:-1]
        u = unary_union([u] + e)
        u = u.intersection(Polygon([(-EXT if not gl.get('nol') else -500, -900), (W+EXT if not gl.get('nor') else W+500, -900), (W+EXT if not gl.get('nor') else W+500, 900), (-EXT if not gl.get('nol') else -500, 900)])) if not gl.get('wide') else u
    return u.buffer(3).buffer(-3).simplify(.45), centers

def polys(u): return [u] if u.geom_type == 'Polygon' else list(u.geoms)
def to_tt(u):
    pen = TTGlyphPen(None)
    for p in polys(u):
        p = orient(p, -1)
        for ring in [p.exterior] + list(p.interiors):
            r = [(round(x), round(y + T)) for x, y in ring.coords[:-1]]
            if len(r) < 3: continue
            pen.moveTo(r[0]); [pen.lineTo(q) for q in r[1:]]; pen.closePath()
    return pen.glyph()
def to_svg(u):
    d = ''
    for p in polys(u):
        p = orient(p, -1)
        for ring in [p.exterior] + list(p.interiors):
            r = [(round(x), round(-y)) for x, y in ring.simplify(1.3).coords[:-1]]
            d += 'M' + 'L'.join(f'{x} {y}' for x, y in r) + 'Z'
    return d

def build():
    order, cmap, fea = D.layout()
    os.makedirs(f'{ROOT}/fonts', exist_ok=True)
    from fontTools.ttLib import TTFont
    for style, (wt, hor, ver) in WEIGHTS.items():
        gs, mt = {}, {}
        for n in ['.notdef', 'space'] + order:
            if n == 'space': gs[n] = TTGlyphPen(None).glyph(); mt[n] = (260, 0); continue
            if n == '.notdef': gs[n] = to_tt(Point(200, 100).buffer(90).difference(Point(200, 100).buffer(55))); mt[n] = (400, 0); continue
            gs[n] = to_tt(draw(G[n], hor, ver)[0]); mt[n] = (int(G[n]['w']), 0)
        fb = FontBuilder(1000, isTTF=True); fb.setupGlyphOrder(list(gs)); fb.setupCharacterMap(cmap); fb.setupGlyf(gs)
        gt = fb.font['glyf']; fb.setupHorizontalMetrics({n: (a, getattr(gt[n], 'xMin', 0) or 0) for n, (a, _) in mt.items()})
        fb.setupHorizontalHeader(ascent=ASC, descent=DESC)
        fb.setupNameTable(dict(familyName='Tiloven Tide', styleName=style, uniqueFontIdentifier=f'TilovenTide-{style}', fullName=f'Tiloven Tide {style}', psName=f'TilovenTide-{style}', version='1.0'))
        fb.setupOS2(sTypoAscender=ASC, sTypoDescender=DESC, sTypoLineGap=0, usWinAscent=1000, usWinDescent=260, usWeightClass=wt, fsSelection=0x40 if wt == 400 else 0x20, sxHeight=300, sCapHeight=470)
        fb.setupPost(); fb.font['head'].macStyle = 1 if wt == 700 else 0
        addOpenTypeFeaturesFromString(fb.font, fea)
        fb.save(f'{ROOT}/fonts/TilovenTide-{style}.ttf')
        f = TTFont(f'{ROOT}/fonts/TilovenTide-{style}.ttf'); f.flavor = 'woff2'; f.save(f'{ROOT}/fonts/TilovenTide-{style}.woff2')
    # JS 用
    out = {}; _, hor, ver = WEIGHTS['Regular']
    for n in D.JS_GLYPHS:
        u, cs = draw(G[n], hor, ver)
        out[n] = dict(w=G[n]['w'], d=to_svg(u), s=[dict(c='M' + 'L'.join(f'{x:.0f} {-y:.0f}' for x, y in np.vstack([c[::7], c[-1:]])), w=round(float(w.max()) + 16)) for c, w in cs])
    os.makedirs(f'{ROOT}/site', exist_ok=True)
    with open(f'{ROOT}/site/glyphs.js', 'w') as f:
        f.write('// script/build_font.py が作る。手で直さない。\n// w=送り幅 d=輪郭(潮線が y=0、下が正) s=[{c:筆の中心線, w:なぞりマスクの太さ}] 書き順どおり\nexport const GLYPHS = {\n' + ''.join(f'  {json.dumps(k)}: {json.dumps(v, separators=(",", ":"))},\n' for k, v in out.items()) + '};\n')
    for n in sorted(os.listdir(f'{ROOT}/fonts')): print(n, os.path.getsize(f'{ROOT}/fonts/{n}'))
if __name__ == '__main__': build()
