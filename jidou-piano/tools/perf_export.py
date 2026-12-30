"""学習した弾き方を小さくして書き出し、平坦さを補う倍率を測る。 python perf_export.py <perf.pt> <perf.pkl> <出力.bin> <検証用.json>"""
import json, pickle, random, struct, sys
import numpy as np, torch
from perf_features import NOTE_DIM, ONSET_DIM
from perf_train import Net

sd = torch.load(sys.argv[1]); net = Net(); net.load_state_dict(sd); net.eval()
data = pickle.load(open(sys.argv[2], 'rb'))
piece = lambda d: d['path'].rsplit('/', 1)[0]
ps = sorted({piece(d) for d in data}); random.Random(3).shuffle(ps); hold = set(ps[:len(ps) // 10])
va = [d for d in data if piece(d) in hold]
roll = lambda a, w, k: np.convolve(a * w, np.ones(k), 'same') / np.maximum(np.convolve(w, np.ones(k), 'same'), 1e-6)
S = {k: [] for k in ('tempo8', 'tempo1', 'vel8', 'velin', 'dev', 'art')}
R = {k: [] for k in S}; res_t, res_v = [], []
with torch.no_grad():
    for d in va:
        x = np.concatenate([d['X'], np.eye(3, dtype=np.float32)[[d['era']] * len(d['X'])]], 1)
        o, n = net(torch.from_numpy(x)[None], torch.from_numpy(d['N']), torch.from_numpy(d['grp']))
        o = o[0].numpy(); n = n.numpy(); w = d['w_t'].astype(float) * d['nxt']
        for A, t, v in ((S, o[:, 0], n), (R, d['y_t'], None)):
            vel, dev, art = (n[:, 0], n[:, 1], n[:, 2]) if v is not None else (d['vel'], d['dev'], d['art'])
            sm = roll(t, w, 9); A['tempo8'].append(sm.std()); A['tempo1'].append((t - sm)[d['w_t']].std())
            g = d['grp']; m = np.bincount(g, vel) / np.bincount(g); s8 = roll(m, np.ones(len(m)), 9)
            A['vel8'].append(s8.std()); A['velin'].append((vel - s8[g]).std()); A['dev'].append(dev.std()); A['art'].append(art.std())
print({k: (round(float(np.mean(S[k])), 3), round(float(np.mean(R[k])), 3), 'x%.2f' % (np.mean(R[k]) / np.mean(S[k]))) for k in S})
head, blob = [], b''
for k, v in sd.items():
    a = v.numpy().astype(np.float32); a2 = a.reshape(a.shape[0], -1) if a.ndim > 1 else a.reshape(1, -1)
    s = np.maximum(np.abs(a2).max(1), 1e-8) / 127
    head.append([k, list(a2.shape)]); blob += s.astype('<f4').tobytes() + np.round(a2 / s[:, None]).astype(np.int8).tobytes()
h = json.dumps(head, separators=(',', ':')).encode()
open(sys.argv[3], 'wb').write(struct.pack('<I', len(h)) + h + blob); print('bytes', 4 + len(h) + len(blob))
# TypeScript の計算が合っているかを確かめるための見本
rng = np.random.default_rng(0)
q = np.sort(np.repeat(np.cumsum(rng.choice([.25, .5, 1, 1.5], 24)), rng.integers(1, 4, 24)))
pitch = rng.integers(36, 90, len(q)); o = np.lexsort((pitch, q)); q, pitch = q[o], pitch[o]
keep = np.r_[True, (np.diff(q) > 0) | (np.diff(pitch) > 0)]; q, pitch = q[keep], pitch[keep]
dur = rng.choice([.25, .5, 1, 2], len(q)); bar = np.stack([q % 3, np.full(len(q), 3.)], 1)
from perf_features import features
X, N, g, *_ = features(q, dur, pitch, bar, .6)
# 小さくしたあとの重みで計算する
at = 4 + len(h); raw = open(sys.argv[3], 'rb').read(); q8 = {}
for k, (r, c) in head:
    s = np.frombuffer(raw, '<f4', r, at); at += 4 * r; w8 = np.frombuffer(raw, np.int8, r * c, at).reshape(r, c); at += r * c
    q8[k] = torch.from_numpy((w8 * s[:, None]).reshape(sd[k].shape).astype(np.float32))
net.load_state_dict(q8)
with torch.no_grad():
    a, b = net(torch.from_numpy(np.concatenate([X, np.tile(np.float32([0, 0, 1]), (len(X), 1))], 1))[None], torch.from_numpy(N), torch.from_numpy(g))
json.dump(dict(q=q.tolist(), dur=dur.tolist(), pitch=pitch.tolist(), bar=bar.tolist(), bp=.6, onset=a[0].numpy().round(4).tolist(), note=b.numpy().round(4).tolist()), open(sys.argv[4], 'w'))
