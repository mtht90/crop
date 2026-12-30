"""楽譜の音の並びから特徴量を作る。src/music/humanize.ts と同じ計算をする(片方だけ直さないこと)。"""
import numpy as np

ONSET_DIM, NOTE_DIM = 34, 12


def lg(x, lo=1e-3):
    return np.log2(np.maximum(x, lo))


def features(q, dur, pitch, bar, bp):
    """q: 弾き始め(四分音符), dur: 長さ, pitch, bar: 小節の頭からの位置と小節の長さ (n,2), bp: 四分音符の秒数
    音は q, pitch の順に並んでいること"""
    n = len(q)
    grp = np.zeros(n, int)
    for i in range(1, n):
        grp[i] = grp[i - 1] + (q[i] - q[i - 1] > 0.004)
    m = grp[-1] + 1
    first = np.searchsorted(grp, np.arange(m))
    last = np.append(first[1:], n) - 1
    oq = q[first]
    low, top = pitch[first].astype(float), pitch[last].astype(float)
    cnt = (last - first + 1).astype(float)
    nxt = np.append(oq[1:] - oq[:-1], 1.0) if m > 1 else np.array([1.0])
    prv = np.append(1.0, nxt[:-1])
    maxdur = np.maximum.reduceat(dur, first)
    topdur = dur[last]
    offmax = np.maximum.accumulate(oq + maxdur)
    rest = np.maximum(0, np.append(oq[1:], oq[-1]) - offmax)
    pos, blen = bar[first, 0], bar[first, 1]

    # 前後 2 拍・8 拍の音の数と、上の音の平均
    def window(w):
        a = np.searchsorted(oq, oq - w - 1e-6)
        b = np.searchsorted(oq, oq + w + 1e-6)
        cn = np.append(0, np.cumsum(cnt))
        ct = np.append(0, np.cumsum(top))
        cl = np.append(0, np.cumsum(low))
        return cn[b] - cn[a], (ct[b] - ct[a]) / (b - a), (cl[b] - cl[a]) / (b - a)

    d2, t2, l2 = window(2.0)
    d8, t8, l8 = window(8.0)
    shift = lambda a, k: a[np.clip(np.arange(m) + k, 0, m - 1)]
    c = lambda x: np.clip(x, -2, 2)
    ph = lambda per: (np.cos(2 * np.pi * oq / per), np.sin(2 * np.pi * oq / per))
    bphase = 2 * np.pi * pos / np.maximum(blen, 0.25)
    X = np.stack([
        lg(nxt) / 3, lg(prv) / 3, lg(nxt * bp) / 3, lg(prv * bp) / 3, np.full(m, np.log2(bp)),
        *ph(1.0), *ph(0.5), *ph(2.0),
        np.cos(bphase), np.sin(bphase), (pos < 0.01).astype(float), blen / 4,
        (top - 64) / 24, (low - 50) / 24, c((top - shift(top, -1)) / 7), c((shift(top, 1) - top) / 7),
        c((low - shift(low, -1)) / 12), c((shift(low, 1) - low) / 12),
        c((top - t2) / 7), c((top - t8) / 12), c((low - l8) / 12), c((t8 - t2) / 7),
        cnt / 4, lg(d2 / (4 * bp)) / 3, lg(d8 / (16 * bp)) / 3,
        lg(topdur) / 3, lg(maxdur) / 3, np.minimum(rest, 2),
        np.exp(-(oq - oq[0]) / 4), np.exp(-(oq[-1] - oq) / 2), np.exp(-(oq[-1] - oq) / 8),
    ], 1)
    g = grp
    rank = np.arange(n) - first[g]
    N = np.stack([
        (pitch - 64) / 24, (pitch - top[g]) / 12, (pitch - low[g]) / 12,
        (pitch == top[g]).astype(float), (pitch == low[g]).astype(float), rank / np.maximum(cnt[g] - 1, 1),
        lg(dur) / 3, c(lg(dur / nxt[g]) / 2), cnt[g] / 4,
        c((pitch - t8[g]) / 12), c((pitch - l8[g]) / 12), (pitch > (t8[g] + l8[g]) / 2).astype(float),
    ], 1)
    assert X.shape[1] == ONSET_DIM and N.shape[1] == NOTE_DIM
    return X.astype(np.float32), N.astype(np.float32), grp, oq, nxt
