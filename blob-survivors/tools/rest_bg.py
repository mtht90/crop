"""Grade a render of the first hall (KayKit Dungeon Pack, CC0) into the power-saving screen's backdrop: one torch in the dark.
The flame that moves on it is Flame02 of Unity's VFX Image Sequences (CC0): every second frame, warmer, its foot faded into the basket.
usage: rest_bg.py render.png torch.webp flame.webp"""
import sys
import numpy as np
from PIL import Image
im = np.asarray(Image.open(sys.argv[1]).convert('RGB').resize((900, 1600)), float) / 255
H, W, _ = im.shape; y, x = np.mgrid[0:H, 0:W]; d = np.hypot((x - 450) / 1.0, (y - 450) / 1.15)
im = im ** 1.7
light = np.exp(-(d / 210) ** 1.25)[..., None] * [1.0, .52, .24] * 1.05 + np.exp(-d / 420)[..., None] * [.16, .10, .09] + np.array([.018, .02, .036])
o = im * light
o *= (np.clip((450 - np.abs(x - 450)) / 130, 0, 1) ** 1.4 * np.clip((H - y) / 500 + .25, 0, 1))[..., None]
o = np.clip(o, 0, 1) ** (1 / 1.7) + np.random.default_rng(1).normal(0, .5 / 255, (H, W, 1))  # a little noise against banding
Image.fromarray((np.clip(o, 0, 1) * 255).round().astype('uint8')).save(sys.argv[2], quality=80, method=6)

sheet = Image.open('public/assets/fx/soft/Flame02.webp').convert('RGBA'); N, w, h = 32, 80, 160; strip = Image.new('RGBA', (w * N, h))
for k in range(N):
    f = k * 2; c = np.asarray(sheet.crop((f % 16 * 32, f // 16 * 64, f % 16 * 32 + 32, f // 16 * 64 + 64)).resize((w, h), Image.LANCZOS), float) / 255
    lum = c[..., :3].max(-1) * c[..., 3]; foot = np.clip((h - 2 - np.arange(h)) / 14, 0, 1)[:, None]; a = np.clip(lum * 1.25, 0, 1) ** .8 * foot; hot = np.clip(lum * 1.15, 0, 1)[..., None]
    rgb = np.array([1, .42, .12]) * (1 - hot) + np.array([1, .88, .56]) * hot
    strip.paste(Image.fromarray((np.dstack([rgb, a]) * 255).round().astype('uint8')), (w * k, 0))
strip.save(sys.argv[3], quality=70, method=6)
