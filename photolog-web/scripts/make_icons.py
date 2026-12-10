#!/usr/bin/env python3
"""アプリアイコン(PNG)を描く: 黒地に白い枠と黄緑のシャッター、録画中の赤い点。"""
from PIL import Image, ImageDraw

def icon(size: int, pad: float) -> Image.Image:
    s = size * 4  # 4倍で描いて縮小(なめらかに)
    im = Image.new('RGB', (s, s), '#111111')
    d = ImageDraw.Draw(im)
    c, r = s / 2, s * (0.5 - pad) * 0.62
    w = max(2, int(s * 0.035))
    d.ellipse([c - r, c - r, c + r, c + r], outline='#ffffff', width=w)
    ri = r * 0.78
    d.ellipse([c - ri, c - ri, c + ri, c + ri], fill='#d4ff3a')
    dot = s * 0.045
    d.ellipse([c + r * 0.95 - dot, c - r * 0.95 - dot, c + r * 0.95 + dot, c - r * 0.95 + dot], fill='#ff4d3d')
    return im.resize((size, size), Image.LANCZOS)

out = 'public/icons/'
icon(192, 0.08).save(out + 'icon-192.png')
icon(512, 0.08).save(out + 'icon-512.png')
icon(512, 0.2).save(out + 'maskable-512.png')
icon(180, 0.08).save(out + 'apple-touch-icon.png')
print('ok')
