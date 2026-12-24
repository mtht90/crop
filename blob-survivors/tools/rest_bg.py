"""Grade a render of the first hall (KayKit Dungeon Pack, CC0) into the power-saving screen's backdrop: one torch in the dark.
The flame is Kenney's (Particle Pack, CC0), from the game's own particle sheet.  usage: rest_bg.py render.png out.webp"""
import sys
import numpy as np
from PIL import Image
im = np.asarray(Image.open(sys.argv[1]).convert('RGB').resize((900, 1600)), float) / 255
H, W, _ = im.shape; y, x = np.mgrid[0:H, 0:W]; d = np.hypot((x - 450) / 1.0, (y - 450) / 1.15)
im = im ** 1.7
light = np.exp(-(d / 210) ** 1.25)[..., None] * [1.0, .52, .24] * 1.05 + np.exp(-d / 420)[..., None] * [.16, .10, .09] + np.array([.018, .02, .036])
o = im * light
sheet = Image.open('public/assets/fx/particles.webp').convert('RGBA').crop((512, 1024, 768, 1280))
f = np.zeros((H, W)); s = 210; a = np.asarray(sheet.resize((s, int(s * 1.1))).getchannel('A'), float) / 255; h = a.shape[0]; top = 505 - int(h * .9); f[top:top + h, 450 - s // 2:450 - s // 2 + s] = a
o += (f ** 1.5)[..., None] * [1.0, .5, .16] * .75 + (f ** 4)[..., None] * [.1, .4, .3] * .8
o *= (np.clip((450 - np.abs(x - 450)) / 130, 0, 1) ** 1.4 * np.clip((H - y) / 500 + .25, 0, 1))[..., None]
o = np.clip(o, 0, 1) ** (1 / 1.7) + np.random.default_rng(1).normal(0, .5 / 255, (H, W, 1))  # a little noise against banding
Image.fromarray((np.clip(o, 0, 1) * 255).round().astype('uint8')).save(sys.argv[2], quality=80, method=6)
