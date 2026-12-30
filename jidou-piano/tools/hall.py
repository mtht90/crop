"""コンサートホールの響き(インパルス応答)を計算する。直方体のホールの反射音 + 拡散した残響。 python hall.py <出力.wav>"""
import sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt, fftconvolve

SR = 44100
BANDS = [(30, 180), (180, 700), (700, 2000), (2000, 5000), (5000, 15000)]
RT = [2.35, 2.15, 1.95, 1.45, 0.8]           # 満席の中ホール。低い音ほど長く残る
WALL = [0.93, 0.92, 0.90, 0.84, 0.72]        # 1回の反射で残る割合


def band(x, i):
    return sosfiltfilt(butter(2, BANDS[i], 'band', fs=SR, output='sos'), x)


def hall(seed=5):
    g = np.random.default_rng(seed)
    n = int(SR * 2.9)
    room = np.array([22.0, 36.0, 14.5])
    src = np.array([10.2, 5.0, 1.6])
    mics = [np.array([10.35, 11.0, 2.8]), np.array([11.65, 11.0, 2.8])]
    out = np.zeros((n, 2))
    direct = np.linalg.norm(src - mics[0])
    for ch, m in enumerate(mics):
        early = np.zeros((len(BANDS), n))
        for ix in range(-3, 4):
            for iy in range(-3, 4):
                for iz in range(-3, 4):
                    k = abs(ix) + abs(iy) + abs(iz)
                    if k == 0 or k > 6:
                        continue
                    img = np.array([(room[a] * i + (src[a] if i % 2 == 0 else room[a] - src[a])) for a, i in enumerate((ix, iy, iz))])
                    d = np.linalg.norm(img - m) * (1 + 0.004 * g.standard_normal())
                    t = (d - direct) / 343 * SR
                    if t >= n - 400:
                        continue
                    side = np.clip((img[0] - m[0]) / d, -1, 1) * (1 if ch else -1)
                    for b in range(len(BANDS)):
                        # 壁は平らではないので、反射をくり返すほど音がにじむ
                        w = int(8 + 60 * k)
                        s = g.standard_normal(w) * np.hanning(w); s /= np.sqrt((s ** 2).sum())
                        i0 = int(t)
                        early[b, i0:i0 + w] += s * WALL[b] ** k * direct / d * (1 + 0.35 * side) * 0.8
        tail = np.zeros((len(BANDS), n))
        t = np.arange(n) / SR
        for b in range(len(BANDS)):
            v = g.standard_normal(n)
            tail[b] = v * np.exp(-6.91 * t / RT[b]) * (1 - np.exp(-(np.maximum(t - 0.012, 0) / 0.045) ** 2))
        y = sum(band(early[b] + tail[b] * 0.021 * [1.25, 1.1, 1, .8, .55][b], b) for b in range(len(BANDS)))
        out[:, ch] = y
    out[:int(.002 * SR)] = 0
    f = np.ones(n); f[-SR // 3:] = np.linspace(1, 0, SR // 3) ** 2
    out *= f[:, None]
    return (out / np.sqrt((out ** 2).sum(0).mean())).astype(np.float32)


def strings(seed=2):
    """ペダルを踏んだとき、開いた 88 鍵ぶんの弦がつられて鳴る響き。倍音をたくさん重ねて作る"""
    g = np.random.default_rng(seed)
    n = int(SR * 3.2); t = np.arange(n) / SR; out = np.zeros((n, 2))
    for key in range(88):
        f0 = 27.5 * 2 ** (key / 12); B = 1e-4 * 2 ** (abs(key - 20) / 14)  # 弦のかたさで倍音がずれる
        for h in range(1, 9):
            f = f0 * h * np.sqrt(1 + B * h * h)
            if f > 5200: break
            a = h ** -.8 * g.uniform(.6, 1) * min(1, 900 / f) ** .35
            tau = max(.25, 2.1 * (220 / max(110, f)) ** .55)
            e = a * np.exp(-t / tau)
            for ch in (0, 1): out[:, ch] += e * np.sin(2 * np.pi * f * t + g.uniform(0, 6.28))
    out *= (np.minimum(1, t / .03) * np.minimum(1, (t[-1] - t) / .4))[:, None]
    return (out / np.sqrt((out ** 2).sum(0).mean())).astype(np.float32)


if __name__ == '__main__':
    h = hall()
    sf.write(sys.argv[1], h / np.abs(h).max() * 0.9, SR)
