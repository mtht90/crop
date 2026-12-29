"""生き物の形を数式(SDF)で作り、なめらかなメッシュにして src/creatures.json に書き出す。 pip install numpy scikit-image"""
import base64, json, numpy as np
from skimage.measure import marching_cubes
hexc = lambda h: np.array([int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]) ** 2.2
L = lambda *a: np.array(a, float)

def rot(p, rx=0, ry=0, rz=0):
    for ax, a in ((0, rx), (1, ry), (2, rz)):
        if a:
            c, s = np.cos(a), np.sin(a); i, j = [(1, 2), (2, 0), (0, 1)][ax]; q = p.copy()
            q[..., i] = c * p[..., i] + s * p[..., j]; q[..., j] = -s * p[..., i] + c * p[..., j]; p = q
    return p
def ell(p, c, r, **k):
    q = rot(p - L(*c), **k); r = L(*r); a = np.linalg.norm(q / r, axis=-1); b = np.linalg.norm(q / r**2, axis=-1); return a * (a - 1) / np.maximum(b, 1e-6)
def cap(p, a, b, r0, r1):
    a, b = L(*a), L(*b); ba = b - a; h = np.clip(((p - a) @ ba) / (ba @ ba), 0, 1); return np.linalg.norm(p - a - h[..., None] * ba, axis=-1) - (r0 + (r1 - r0) * h)

class C:
    def __init__(s): s.parts = []; s.paint = []; s.cut = []
    def e(s, c, r, col, k=.08, mirror=False, **kw):
        s.parts.append((lambda p: ell(p, c, r, **kw), hexc(col), k))
        if mirror: s.parts.append((lambda p: ell(p, (-c[0], c[1], c[2]), r, **{q: (v if q == 'rx' else -v) for q, v in kw.items()}), hexc(col), k))
        return s
    def c(s, a, b, r0, r1, col, k=.08, mirror=False):
        s.parts.append((lambda p: cap(p, a, b, r0, r1), hexc(col), k))
        if mirror: s.parts.append((lambda p: cap(p, (-a[0], *a[1:]), (-b[0], *b[1:]), r0, r1), hexc(col), k))
        return s
    def spot(s, c, r, col, soft=.05, mirror=False):   # 表面に塗る模様
        for m in ((1, -1) if mirror else (1,)): s.paint.append(((c[0] * m, c[1], c[2]), r, hexc(col), soft))
        return s
    def dist(s, p):
        d = None
        for f, _, k in s.parts:
            x = f(p)
            if d is None: d = x
            else: h = np.clip(.5 + .5 * (d - x) / k, 0, 1); d = d * (1 - h) + x * h - k * h * (1 - h)
        return d
    def color(s, p):
        ds = np.stack([f(p) for f, _, _ in s.parts], -1); w = np.exp(-(ds - ds.min(-1, keepdims=True)) / .012); w /= w.sum(-1, keepdims=True)
        col = w @ np.stack([c for _, c, _ in s.parts])
        for c, r, h, soft in s.paint:
            d = np.linalg.norm((p - L(*c)) / L(*r), axis=-1); a = np.clip((1 - d) / soft + .5, 0, 1); a = (a * a * (3 - 2 * a))[..., None]; col = col * (1 - a) + h * a
        return col
    def front(s, x, y):     # 正面から見た表面の位置
        z = np.linspace(1.4, -1, 2400); d = s.dist(np.stack([np.full_like(z, x), np.full_like(z, y), z], -1)); return float(z[np.argmax(d < 0)])
    def mesh(s, n=74):
        lo, hi = L(-1.05, -.05, -1.05), L(1.05, 2.05, 1.05); g = np.stack(np.meshgrid(*[np.linspace(lo[i], hi[i], n) for i in range(3)], indexing='ij'), -1)
        v, f, _, _ = marching_cubes(s.dist(g), 0, spacing=tuple((hi - lo) / (n - 1))); v += lo; e = 1e-3
        for _ in range(2):
            N = np.stack([s.dist(v + e * np.eye(3)[i]) - s.dist(v - e * np.eye(3)[i]) for i in range(3)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True); v = v - N * s.dist(v)[:, None]
        ao = np.ones(len(v))
        for h in (.06, .13, .24, .4): ao -= .55 * np.clip(h - np.minimum(s.dist(v + N * h), (v + N * h)[:, 1] + .02), 0, None)
        a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
        if ((np.cross(b - a, c - a) * N[f[:, 0]]).sum(-1)).mean() < 0: f = f[:, ::-1]
        ao = np.clip(ao, .35, 1)[:, None]; col = s.color(v); col = col * (ao + (1 - ao) * col * .55)  # 影は色を残して濃く
        b64 = lambda x: base64.b64encode(np.ascontiguousarray(x).tobytes()).decode()
        return dict(p=b64((v * 12000).astype('<i2')), n=b64(np.round(N * 127).astype('i1')), c=b64((np.clip(col, 0, 1) * 65535).astype('<u2')), i=b64(f.astype('<u2'))), len(f)

out = {}
def add(name, c, eye, mouth):   # eye: x, y, 半径 / mouth: y, 幅, 種類
    m, n = c.mesh(66); m['lo'] = c.mesh(36)[0]; x, y, r = eye; m['eye'] = [x, y, c.front(x, y), r]; m['mouth'] = [mouth[0], c.front(0, mouth[0]), mouth[1], mouth[2]] if mouth else None; out[name] = m; print(name, n, 'triangles')

# 1 ひよこ玉: まんまる、ちょこんとした羽とくちばし
Y, O = '#ea8420', '#8a3d1c'
add('chick', C().e((0, .74, 0), (.66, .66, .62), Y).e((.66, .68, .02), (.13, .3, .24), '#d06a14', .07, True, rz=.45).e((0, .74, .66), (.17, .1, .17), O, .015)
    .c((.03, 1.36, 0), (.16, 1.62, -.06), .085, .05, Y, .06).c((-.03, 1.36, 0), (-.13, 1.56, -.03), .08, .045, Y, .06).c((0, .7, -.55), (0, .86, -.84), .17, .06, '#d06a14', .12)
    .e((.25, .08, .1), (.17, .09, .25), O, .02, True).spot((0, .42, .5), (.42, .36, .5), '#f3d9a6', .15), (.25, .92, .085), None)
# 2 もちうさ: たれ耳、白いおなか
P, W = '#4596dc', '#e6eef2'
add('bunny', C().e((0, .5, 0), (.5, .5, .45), P).e((0, 1.08, .03), (.57, .47, .5), P, .1).e((.5, .97, -.08), (.17, .5, .13), '#3278bd', .05, True, rz=.36).e((.0, .98, .5), (.17, .12, .1), W, .06)
    .e((.24, .11, .16), (.19, .13, .3), P, .05, True).c((.4, .66, .16), (.52, .48, .36), .13, .12, P, .05, True).e((0, .4, -.5), (.18, .18, .18), W, .03)
    .spot((0, .48, .42), (.33, .34, .4), W, .12).e((0, 1.04, .6), (.055, .038, .04), '#26415f', .01), (.25, 1.12, .085), (.925, .075, 'w'))
# 3 ぷくがえる: 目が上に飛び出した青緑
T, B = '#5aad36', '#dfe8b4'
add('frog', C().e((0, .62, 0), (.74, .57, .6), T).e((.34, 1.13, .16), (.25, .25, .23), T, .08, True).e((.42, .1, .2), (.27, .11, .32), '#478f2a', .05, True).c((.55, .52, .3), (.62, .24, .48), .13, .15, T, .07, True)
    .spot((0, .46, .58), (.42, .33, .4), B, .1).spot((.3, 1.0, -.45), (.17, .15, .3), '#38761f', .15, True).spot((0, .98, -.5), (.13, .12, .3), '#38761f', .15)
    .c((0, 1.14, -.06), (0, 1.4, -.1), .04, .03, '#79c832', .05).e((.15, 1.46, -.1), (.17, .05, .1), '#8edb35', .02, False, rz=-.4).e((-.14, 1.44, -.1), (.15, .05, .1), '#8edb35', .02, False, rz=.4), (.34, 1.17, .125), (.76, .24, 'u'))
json.dump(out, open('src/creatures.json', 'w'))
