# 効果音と BGM を作る
#   ・効果音: Kenney Impact Sounds(CC0)の皿・木の音に、合成した琴・太鼓・風切り音を重ねる
#   ・BGM: OpenGameArt の 2 曲を、音量をそろえて MP3 にする
# 使い方: python3 scripts/make_audio.py <Kenney impact-sounds の Audio フォルダ> <タイトル曲> <プレイ曲>
# 必要なもの: numpy, scipy, ffmpeg
import os, subprocess, sys, tempfile
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile

IMPACT, BGM_TITLE, BGM_PLAY = sys.argv[1:4]
OUT = 'public/audio'
SR = 44100
rng = np.random.default_rng(7)


def load(path):
    """ogg などを ffmpeg で 44.1kHz モノラルの float にして読む"""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def kenney(name):
    return load(os.path.join(IMPACT, name + '.ogg'))


def env(n, attack, decay_s):
    t = np.arange(n) / SR
    e = np.exp(-t / decay_s)
    a = max(1, int(attack * SR))
    e[:a] *= np.linspace(0, 1, a)
    return e


def mix(*parts, length=None):
    """(音, 何秒後に鳴らすか, 音量) を重ねる"""
    n = length or max(int(off * SR) + len(x) for x, off, _ in parts)
    y = np.zeros(n)
    for x, off, g in parts:
        i = int(off * SR)
        m = min(len(x), n - i)
        y[i:i + m] += x[:m] * g
    return y


def lp(x, hz, order=2):
    return sosfilt(butter(order, hz, 'low', fs=SR, output='sos'), x)


def hp(x, hz, order=2):
    return sosfilt(butter(order, hz, 'high', fs=SR, output='sos'), x)


# ---- 琴(カープラス・ストロングで弦をはじく) ----
def koto(freq, dur=1.4, bright=0.55):
    n = int(dur * SR)
    N = int(round(SR / freq))
    # はじいた瞬間の弦の形: 少しこもらせたノイズ
    exc = lp(rng.uniform(-1, 1, N), 2500 + 6000 * bright)
    y = np.zeros(n + N)
    y[:N] = exc
    damp = 0.4985 + 0.0013 * bright
    for k in range(1, -(-(n + N) // N)):
        prev = y[(k - 1) * N:k * N]
        cur = damp * (prev + np.roll(prev, 1))
        m = min(N, len(y) - k * N)
        y[k * N:k * N + m] = cur[:m]
    y = y[:n]
    # 爪が当たる音と、胴の響き
    pick = hp(rng.uniform(-1, 1, int(0.012 * SR)), 3000) * env(int(0.012 * SR), 0.0005, 0.003)
    y = mix((y, 0, 1.0), (pick, 0, 0.35), length=n)
    body = lp(y, 900)
    y = y + 0.35 * body
    return y * env(n, 0.001, dur * 0.45)


# ---- 太鼓 ----
def taiko(dur=0.7, f0=118, f1=58):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / 0.05)
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) * env(n, 0.001, 0.22)
    skin = lp(rng.uniform(-1, 1, n), 1800) * env(n, 0.0005, 0.03)
    return np.tanh(1.6 * (tone + 0.5 * skin))


# ---- 風切り音(帯域を動かしたノイズ) ----
def whoosh(dur=0.2, f_from=700, f_to=3200, decay=0.08):
    n = int(dur * SR)
    noise = rng.uniform(-1, 1, n)
    y = np.zeros(n)
    blocks = 24
    edges = np.linspace(0, n, blocks + 1).astype(int)
    for i in range(blocks):
        fc = f_from * (f_to / f_from) ** (i / (blocks - 1))
        sos = butter(2, [fc * 0.7, min(fc * 1.4, SR / 2 - 100)], 'band', fs=SR, output='sos')
        a, b = max(0, edges[i] - 400), edges[i + 1]
        seg = sosfilt(sos, noise[a:b])
        y[edges[i]:b] = seg[edges[i] - a:]
    t = np.arange(n) / SR
    shape = np.minimum(1, t / (dur * 0.35)) * np.exp(-np.maximum(0, t - dur * 0.35) / decay)
    return y * shape


def norm(y, peak=0.89):
    y = y - np.mean(y)
    fade = int(0.03 * SR)
    y[-fade:] *= np.linspace(1, 0, fade)
    return y / (np.max(np.abs(y)) + 1e-9) * peak


def save(name, y):
    y = norm(y)
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        wavfile.write(f.name, SR, (y * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f.name, '-ac', '1', '-b:a', '96k', os.path.join(OUT, name + '.mp3')], check=True)
    print(name, f'{len(y) / SR:.2f}s')


D4 = 293.66
semi = lambda s: D4 * 2 ** (s / 12)

# 皿を置く音(皿の音 2 つを重ねて、少しだけ明るく)
save('clink', mix((kenney('impactPlate_light_002'), 0, 1.0), (hp(kenney('impactGlass_light_001'), 1500), 0.0, 0.35)))
# 琴: 1 本だけ作り、ゲームの中で音の高さを変えて鳴らす(コンボが続くほど上がっていく)
save('koto', koto(D4, 1.6))
# 皿を投げたときの風切り
save('swipe', whoosh(0.2))
# ゴミ箱(桶に落ちる木の音 + 下へ落ちる風切り)
save('trash', mix((whoosh(0.16, 1800, 500, 0.05), 0, 0.5), (kenney('impactWood_medium_002'), 0.05, 1.0), (lp(taiko(0.3, 140, 80), 400), 0.05, 0.5)))
# 金の皿: 琴の速い上がりと、きらきら
sparkle = sum(np.sin(2 * np.pi * f * np.arange(int(0.9 * SR)) / SR) * env(int(0.9 * SR), 0.002, 0.25) for f in (2349, 2960, 3520, 4699))
save('gold', mix((koto(semi(12), 1.0, 0.8), 0, 0.8), (koto(semi(19), 1.0, 0.8), 0.06, 0.8), (koto(semi(24), 1.2, 0.8), 0.12, 0.9),
                 (sparkle, 0.12, 0.12), (hp(kenney('impactGlass_light_003'), 2000), 0.12, 0.4)))
# 10 コンボごと: 太鼓「ドンドン」と、琴の和音をかき鳴らす
strum = mix(*[(koto(semi(s), 1.4, 0.7), i * 0.025, 0.55) for i, s in enumerate((0, 7, 12, 14, 19, 24))])
save('combo', mix((taiko(), 0, 1.0), (taiko(), 0.16, 1.0), (strum, 0.3, 0.9)))
# 皿を流した(軽いミス): こもった低い太鼓 1 つ
save('soft', mix((lp(taiko(0.4, 90, 50), 600), 0, 1.0)))

# ---- BGM: 音量をそろえて MP3 に ----
for src, name in ((BGM_TITLE, 'bgm-title'), (BGM_PLAY, 'bgm-play')):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', 'loudnorm=I=-17:TP=-1.5:LRA=11', '-ar', '44100', '-ac', '2', '-b:a', '96k',
                    os.path.join(OUT, name + '.mp3')], check=True)
    print(name)
