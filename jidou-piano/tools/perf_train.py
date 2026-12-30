"""弾き方のモデルを学習する。 python perf_train.py <perf.pkl> <出力.pt> <分>"""
import pickle, random, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from perf_features import NOTE_DIM, ONSET_DIM

torch.set_num_threads(2)
H = 72


class Net(nn.Module):
    """まとまり(同時に鳴る音)ごとに前後を見る GRU と、音ごとの小さな網"""

    def __init__(self):
        super().__init__()
        self.inp = nn.Linear(ONSET_DIM + 3, H)
        self.g1 = nn.GRU(H, H, batch_first=True, bidirectional=True)
        self.mid = nn.Linear(2 * H, H)
        self.g2 = nn.GRU(H, H, batch_first=True, bidirectional=True)
        self.on = nn.Linear(2 * H, 3)          # テンポ, ペダル, 踏みかえ
        self.n1 = nn.Linear(2 * H + NOTE_DIM, 64)
        self.n2 = nn.Linear(64, 3)             # 強さ, ずれ, 音のつなぎ

    def forward(self, x, notes, idx, drop=0.0):
        h = torch.tanh(self.inp(x))
        h, _ = self.g1(F.dropout(h, drop, self.training))
        h = torch.tanh(self.mid(h))
        h, _ = self.g2(F.dropout(h, drop, self.training))
        o = self.on(h)
        f = h.reshape(-1, 2 * H)[idx]
        return o, self.n2(torch.tanh(self.n1(torch.cat([f, notes], 1))))


def batch(data, size, L):
    X, N, I, T, W, V, NX, D, WD, A, P, WP, E = ([] for _ in range(13))
    for b in range(size):
        d = random.choice(data)
        m = len(d['X']); s = random.randint(0, max(0, m - L)); e = min(m, s + L)
        x = np.zeros((L, ONSET_DIM + 3), np.float32)
        x[:e - s, :ONSET_DIM] = d['X'][s:e]
        if random.random() > 0.25:
            x[:e - s, ONSET_DIM + d['era']] = 1
        pad = lambda a, dim=(): np.concatenate([a[s:e], np.zeros((L - e + s,) + dim, a.dtype)])
        X.append(x); T.append(pad(d['y_t'])); W.append(pad(d['w_t'].astype(np.float32))); NX.append(pad(d['nxt'])); P.append(pad(d['y_p'], (2,)))
        w = np.zeros(L, np.float32); w[:e - s] = d['w_p']; WP.append(w)
        a, z = np.searchsorted(d['grp'], [s, e])
        N.append(d['N'][a:z]); I.append(d['grp'][a:z] - s + b * L); V.append(d['vel'][a:z]); D.append(d['dev'][a:z]); WD.append(d['wd'][a:z].astype(np.float32)); A.append(d['art'][a:z])
    t = lambda a: torch.from_numpy(np.stack(a)); c = lambda a: torch.from_numpy(np.concatenate(a))
    return t(X), c(N), c(I), t(T), t(W), t(NX), t(P), t(WP), c(V), c(D), c(WD), c(A)


def losses(net, b, drop=0.0):
    X, N, I, T, W, NX, P, WP, V, D, WD, A = b
    o, n = net(X, N, I, drop)
    y = o[..., 0]
    wt = W * NX.clamp(0.1, 2).sqrt()
    lt = (F.huber_loss(y, T, reduction='none', delta=0.3) * wt).sum() / wt.sum()
    # 1〜4拍くらいの大きなうねりも合わせる
    ls = 0
    for k in (4, 12):
        num = F.avg_pool1d((NX * W * y.exp())[:, None], k, 2)[:, 0]; den = F.avg_pool1d((NX * W * T.exp())[:, None], k, 2)[:, 0]
        m = den > 1e-4
        ls = ls + ((num[m] + 1e-5).log() - (den[m] + 1e-5).log()).pow(2).mean()
    lp = (F.binary_cross_entropy_with_logits(o[..., 1:], P, reduction='none').mean(-1) * WP).sum() / WP.sum().clamp(1)
    lv = F.mse_loss(n[:, 0], V)
    ld = (F.huber_loss(n[:, 1], D, reduction='none') * WD).sum() / WD.sum()
    la = F.huber_loss(n[:, 2], A)
    return lt * 4 + ls * 2 + lp * 0.5 + lv * 25 + ld * 0.5 + la, dict(tempo=lt, span=ls, pedal=lp, vel=lv, dev=ld, art=la), (o, n)


if __name__ == '__main__':
    data = pickle.load(open(sys.argv[1], 'rb'))
    piece = lambda d: d['path'].rsplit('/', 1)[0]
    ps = sorted({piece(d) for d in data}); random.Random(3).shuffle(ps)
    hold = set(ps[:len(ps) // 10])
    tr = [d for d in data if piece(d) not in hold]; va = [d for d in data if piece(d) in hold]
    print(len(tr), len(va), flush=True)
    net = Net(); print(sum(p.numel() for p in net.parameters()), 'params')
    random.seed(0); vb = [batch(va, 24, 256) for _ in range(6)]
    budget = float(sys.argv[3]) * 60; t0 = time.time(); best = 9e9; step = 0
    opt = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=0.02)
    while time.time() - t0 < budget:
        r = (time.time() - t0) / budget
        for g in opt.param_groups: g['lr'] = 3e-3 * min(1, step / 100) * (0.02 + 0.98 * (1 + np.cos(np.pi * r)) / 2)
        net.train(); l, _, _ = losses(net, batch(tr, 24, 224), 0.15)
        opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.0); opt.step(); step += 1
        if step % 150 == 0:
            net.eval()
            with torch.no_grad():
                R = [losses(net, b) for b in vb]
            tot = np.mean([float(x[0]) for x in R])
            print(step, int(time.time() - t0), 'val %.4f' % tot, {k: round(float(np.mean([float(x[1][k]) for x in R])), 4) for k in R[0][1]}, flush=True)
            if tot < best: best = tot; torch.save(net.state_dict(), sys.argv[2])
    net.load_state_dict(torch.load(sys.argv[2])); net.eval()
    # 見たことのない曲で、実際の演奏とどれだけ似ているか
    C = {'vel': [], 'tempo': [], 'art': []}; S = {k: [[], []] for k in C}; acc = []
    with torch.no_grad():
        for d in va:
            x = np.concatenate([d['X'], np.eye(3, dtype=np.float32)[[d['era']] * len(d['X'])]], 1)
            o, n = net(torch.from_numpy(x)[None], torch.from_numpy(d['N']), torch.from_numpy(d['grp']))
            for k, p, y in (('vel', n[:, 0].numpy(), d['vel']), ('tempo', o[0, :, 0].numpy()[d['w_t']], d['y_t'][d['w_t']]), ('art', n[:, 2].numpy(), d['art'])):
                C[k].append(np.corrcoef(p, y)[0, 1]); S[k][0].append(p.std()); S[k][1].append(y.std())
            if d['w_p']: acc.append(((o[0, :, 1:].numpy() > 0) == (d['y_p'] > 0.5)).mean(0))
    print('相関', {k: round(float(np.nanmean(v)), 3) for k, v in C.items()}, 'ばらつき 予測/実際', {k: (round(float(np.mean(a)), 3), round(float(np.mean(b)), 3)) for k, (a, b) in S.items()}, 'pedal acc', np.mean(acc, 0))
