"""ASAP データセット(楽譜と実演の対応)を学習用に変換する。 python perf_data.py <asap-dataset> <出力.pkl>"""
import glob, os, pickle, re, sys
from multiprocessing import Pool
import numpy as np
from perf_features import features

SN = re.compile(r'^snote\(([^,]+),\[(\w),([^\]]*)\],(-?\d+),(-?\d+):([-\d]+),([^,]*),([^,]*),([-\d.]+),([-\d.]+),\[(.*?)\]\)-note\([^,]+,(?:\[(\w),([^\]]*)\],(-?\d+)|(\d+)),(\d+),(\d+),(?:\d+,)?(\d+)(?:,\d+,\d+)?\)')
STEP = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
ACC = {'n': 0, '#': 1, 'b': -1, '##': 2, 'x': 2, 'bb': -2, '-': 0, '': 0}
ERA = lambda p: 0 if '/Bach/' in p else 1 if re.search('/(Haydn|Mozart|Beethoven|Schubert)/', p) else 2


def frac(s):
    t = 0.0
    for a in s.split('+'):
        a = a.split('/')
        try:
            t += float(a[0]) / np.prod([float(x) for x in a[1:]] or [1])
        except (ValueError, ZeroDivisionError):
            return 0.0
    return t


def load(path):
    rows, ped, units, rate = [], [], 480, 500000
    for l in open(path, errors='replace'):
        if l.startswith('snote'):
            m = SN.match(l)
            if not m or 'grace' in m[11]:
                continue
            pitch = int(m[15]) if m[15] else STEP[m[12]] + ACC.get(m[13], 0) + 12 * (int(m[14]) + 1)
            rows.append((float(m[9]), float(m[10]), frac(m[8]) * 4, pitch, int(m[5]), float(m[16]), float(m[17]), float(m[18])))
        elif l.startswith('sustain'):
            a = l[8:l.index(')')].split(',')
            ped.append((float(a[0]), float(a[1])))
        elif l.startswith('info(midiClockUnits'):
            units = float(l.split(',')[1].split(')')[0])
        elif l.startswith('info(midiClockRate'):
            rate = float(l.split(',')[1].split(')')[0])
    if len(rows) < 80:
        return None
    r = np.array(rows)
    sec = rate / 1e6 / units
    beats = r[:, 1] - r[:, 0]
    ok = (beats > 0) & (r[:, 2] > 0)
    # 拍の単位は拍子の分母なので、四分音符に直す(小節ごと)
    ratio = np.where(ok, r[:, 2] / np.maximum(beats, 1e-6), np.nan)
    ms = r[:, 4]
    um = np.unique(ms)
    per = {}
    prev = 1.0
    for u in um:
        v = np.nanmedian(ratio[ms == u]) if np.any(ok & (ms == u)) else prev
        prev = per[u] = v if v in (0.5, 1.0, 2.0, 0.25) else float(np.round(v * 4) / 4 or prev)
    start, q0, b0, lastp = {}, 0.0, None, 1.0
    starts_b = [r[ms == u, 0].min() for u in um]
    for i, u in enumerate(um):
        if b0 is not None:
            q0 += (starts_b[i] - b0) * lastp
        b0, lastp = starts_b[i], per[u]
        start[u] = (q0, b0)
    q = np.array([start[u][0] + (b - start[u][1]) * per[u] for u, b in zip(ms, r[:, 0])])
    lens = np.diff([start[u][0] for u in um])
    typical = np.median(lens) if len(lens) else 4.0
    blen = {u: (lens[i] if i < len(lens) else typical) for i, u in enumerate(um)}
    bar = np.array([[qq - start[u][0], blen[u]] for qq, u in zip(q, ms)])
    if len(lens) and lens[0] < typical - 0.01:  # 弱起
        k = ms == um[0]
        bar[k, 0] += typical - lens[0]
        bar[k, 1] = typical
    dur = np.where(r[:, 2] > 0, r[:, 2], 0.125)
    pitch, on, off, vel = r[:, 3], r[:, 5] * sec, r[:, 6] * sec, r[:, 7]
    o = np.lexsort((pitch, np.round(q, 3)))
    q, dur, pitch, bar, on, off, vel = q[o], dur[o], pitch[o], bar[o], on[o], off[o], vel[o]
    X, N, grp, oq, nxt = features(q, dur, pitch, bar, 0.5)  # まとまりを得るための仮の計算
    m = len(oq)
    ot = np.array([np.median(on[grp == g]) for g in range(m)])
    # 時間が逆向きになるところは対応づけの誤り
    dt = np.diff(ot)
    good = (dt > 0.01) & (nxt[:-1] > 0)
    if good.mean() < 0.8 or m < 60:
        return None
    lbp = np.log(np.maximum(dt, 0.01) / nxt[:-1])
    w = nxt[:-1] * good
    s = np.argsort(lbp)
    bp = float(np.exp(lbp[s][np.searchsorted(np.cumsum(w[s]), w.sum() / 2)]))
    if not 0.12 < bp < 4:
        return None
    X, N, grp, oq, nxt = features(q, dur, pitch, bar, bp)
    y_t = np.append(np.clip(lbp - np.log(bp), -1.5, 1.8), 0)
    w_t = np.append(good & (np.abs(lbp - np.log(bp)) < 1.8), False)
    dev = np.clip(on - ot[grp], -0.09, 0.09)
    wd = np.abs(on - ot[grp]) < 0.12
    local = np.exp(np.append(lbp, np.log(bp)))
    art = np.clip(np.log(np.maximum(off - on, 0.02) / np.maximum(dur * local[grp], 0.02)), -2.5, 1.0)
    y_p = np.zeros((m, 2)); w_p = 0.0
    if len(ped) > 20:
        w_p = 1.0
        p = np.array(ped); pt = p[:, 0] * sec; pv = p[:, 1]
        at = lambda t: pv[np.clip(np.searchsorted(pt, t, 'right') - 1, 0, len(pv) - 1)]
        end = np.append(ot[1:], ot[-1] + 1)
        y_p[:, 0] = at(ot + 0.6 * (end - ot)) >= 50
        low = np.array([min(at(t - 0.1), pv[(pt >= t - 0.1) & (pt <= t + 0.18)].min(initial=127)) for t in ot])
        y_p[:, 1] = low < 50
    return dict(path=path, era=ERA(path), X=X, N=N, grp=grp, nxt=nxt.astype(np.float32), y_t=y_t.astype(np.float32), w_t=w_t,
                vel=(vel / 127).astype(np.float32), dev=(dev / 0.03).astype(np.float32), wd=wd, art=art.astype(np.float32), y_p=y_p.astype(np.float32), w_p=w_p, bp=bp)


def safe(p):
    try:
        return load(p)
    except Exception as e:
        return f'{p}: {e!r}'


if __name__ == '__main__':
    root, out = sys.argv[1:3]
    fs = sorted(glob.glob(root + '/**/*.match', recursive=True))
    with Pool(4) as p:
        r = p.map(safe, fs, 8)
    bad = [x for x in r if isinstance(x, str)]
    good = [x for x in r if isinstance(x, dict)]
    print(len(fs), 'ok', len(good), 'none', sum(x is None for x in r), 'err', len(bad), bad[:3])
    print('bp', np.percentile([g['bp'] for g in good], [5, 50, 95]), 'tempo sd', np.mean([g['y_t'][g['w_t']].std() for g in good]),
          'pedal', np.mean([g['y_p'][:, 0].mean() for g in good if g['w_p']]), 'change', np.mean([g['y_p'][:, 1].mean() for g in good if g['w_p']]))
    pickle.dump(good, open(out, 'wb'))
