"""Salamander Grand Piano V3 から、アプリで使う音を書き出す。 python tools/make_samples.py <Salamander のフォルダ> public/piano"""
import json, os, re, subprocess, sys
from multiprocessing import Pool
import numpy as np, soundfile as sf
from scipy.signal import firwin2, fftconvolve
sys.path.insert(0, os.path.dirname(__file__))
from hall import hall, strings

SR = 44100
SRC, OUT = sys.argv[1:3]
WAV = SRC + '/44.1khz16bit/'
NAMES = ['A0'] + [f'{n}{o}' for o in range(1, 8) for n in ('C', 'D#', 'F#', 'A')] + ['C8']
TOP = [26, 34, 36, 43, 46, 50, 56, 64, 72, 80, 88, 96, 104, 112, 120, 127]  # 各段が受け持つ強さの上限
LAYERS = [2, 5, 8, 11, 13, 16]
WIDTH = 0.32  # 左右の広がり。弦のすぐ上で録った音なので、客席で聞く広さまで狭める
# 実際のコンサート録音との差から決めた補正 (Hz, dB)
EQ = [(0, 0), (40, 0.5), (70, -0.8), (95, -2.2), (140, -1.6), (220, 0), (700, .4), (1600, -.6), (2800, -1.2), (4200, 0), (6500, 2.4), (10000, 3), (15000, 1), (SR / 2, 0)]
FIR = firwin2(4097, [f / (SR / 2) for f, _ in EQ], [10 ** (d / 20) for _, d in EQ])


def eq(x):
    y = np.stack([fftconvolve(x[:, c], FIR)[2048:2048 + len(x)] for c in (0, 1)], 1)
    m, s = (y[:, 0] + y[:, 1]) / 2, (y[:, 0] - y[:, 1]) / 2 * WIDTH
    return np.stack([m + s, m - s], 1)


def mp3(y, name, rate='160k'):
    p = f'{OUT}/{name}.mp3'
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(y.shape[1]), '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, p], input=y.astype('<f4').tobytes())
    assert r.returncode == 0


def cut(x):
    a = np.abs(x[:SR // 2]).max(1)
    return x[max(0, int(np.argmax(a > a.max() * 0.03)) - 90):]


def loud(x):
    return float(20 * np.log10(np.sqrt((x[:int(SR * .6)] ** 2).mean()) + 1e-9))


def one(a):
    i, name = a
    lv, gains = [], []
    raw = {}
    for l in range(1, 17):
        x, _ = sf.read(f'{WAV}{name}v{l}.wav', dtype='float32', always_2d=True)
        x = eq(cut(x)); raw[l] = x; lv.append(loud(x))
    for l in LAYERS:
        x = raw[l]
        sec = float(np.interp(i, [0, 8, 15, 20, 24, 29], [17, 15, 11.5, 8, 4.5, 2.2]))
        x = x[:int(sec * SR)].copy()
        f = min(len(x), int(SR * sec * .22))
        x[-f:] *= (np.cos(np.linspace(0, np.pi, f)) * .5 + .5)[:, None]
        pk = np.abs(x).max()
        mp3(x / pk * 0.89, f'{name.replace("#", "s")}-{l}')
        gains.append(round(float(pk / 0.89), 5))
    return lv, gains


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    tune = {}
    for m in re.finditer(r'\\([A-G]#?\d)v1\.wav.*?tune=(-?\d+)', open(SRC + '/SalamanderGrandPianoV3Retuned.sfz').read()):
        tune[m[1]] = int(m[2])
    with Pool(3) as p:
        r = p.map(one, list(enumerate(NAMES)), 1)
    lv = np.array([a for a, _ in r])
    # 鍵盤ごとの録音のむらをならした、強さと音量の関係
    from scipy.ndimage import gaussian_filter
    mid = np.array([(a + b) / 2 for a, b in zip([1] + [t + 1 for t in TOP[:-1]], TOP)])
    sm = gaussian_filter(lv, (2.2, 1.0), mode='nearest')
    vel = np.array([1, 20, 35, 50, 65, 80, 95, 110, 127])
    want = [[round(float(np.interp(v, mid, row) + 20 * .5 * np.log10(max(v, 12) / 80)), 2) for v in vel] for row in sm]
    json.dump(dict(names=[n.replace('#', 's') for n in NAMES], layers=[dict(id=l, vel=float(mid[l - 1])) for l in LAYERS], tune=[tune.get(n, 0) for n in NAMES],
                   gain=[g for _, g in r], level=[[round(lv[i][l - 1], 2) for l in LAYERS] for i in range(30)], vel=vel.tolist(), want=want), open('src/samples.json', 'w'), separators=(',', ':'))
    h = hall(); mp3(h / np.abs(h).max() * .89, 'hall', '192k')
    h = strings(); mp3(h / np.abs(h).max() * .89, 'strings', '160k')
    rd = lambda n: eq(sf.read(f'{WAV}{n}.wav', dtype='float32', always_2d=True)[0])
    for k in ('pedalD1', 'pedalD2', 'pedalU1', 'pedalU2'):
        x = rd(k)[:int(1.6 * SR)]; mp3(x / np.abs(x).max() * .8, k, '96k')
    for k in range(4, 89, 7):
        x = rd(f'rel{k}')[:int(.5 * SR)]; mp3(x / np.abs(x).max() * .8, f'rel{k + 20}', '96k')
