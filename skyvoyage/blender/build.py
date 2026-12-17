"""そらめぐり — 名所をまとめて組み立てて書き出す

使い方(Blender 本体でも、pip の bpy でも動く):
  blender -b -P blender/build.py -- [名所のid ...] [--thumbs]
  python blender/build.py [名所のid ...] [--thumbs]

出力:
  public/models/<id>.glb    … 名所と周りの地形(頂点カラーに陰影を焼き込み済み)
  public/thumbs/<id>.jpg    … メニュー用の絵(--thumbs のときだけ Cycles で描く)
  public/scenes/<id>.json   … 飛ぶ道・太陽・霧・水面などブラウザ側の設定
"""

import importlib
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.dirname(HERE)

import lib  # noqa: E402

ORDER = ['fuji', 'greatwall', 'taj', 'giza', 'colosseum', 'goldengate', 'eiffel']


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    thumbs = '--thumbs' in argv
    only_thumbs = '--only-thumbs' in argv
    ids = [a for a in argv if not a.startswith('--')] or ORDER
    for d in ('models', 'thumbs', 'scenes'):
        os.makedirs(os.path.join(ROOT, 'public', d), exist_ok=True)
    for sid in ids:
        t0 = time.time()
        mod = importlib.import_module('landmarks.' + sid)
        lib.reset()
        meta = mod.build()
        print(f'[{sid}] 木 {sum(len(v) for v in lib.TREES.values()):,} 本', flush=True)
        nt = sum(len(o.data.polygons) for o in __import__('bpy').context.scene.objects if o.type == 'MESH')
        print(f'[{sid}] 形 {nt:,} 面  {time.time() - t0:.1f}s', flush=True)
        if not only_thumbs:
            nv = lib.bake_colors(rays=meta.get('ao_rays', 14))
            print(f'[{sid}] 陰影 {nv:,} 頂点  {time.time() - t0:.1f}s', flush=True)
            lib.export_glb(os.path.join(ROOT, 'public', 'models', sid + '.glb'))
            meta['id'] = sid
            meta['model'] = f'models/{sid}.glb'
            meta['thumb'] = f'thumbs/{sid}.jpg'
            meta['facade'] = dict(lib.FACADE)
            meta.pop('thumb_cam', None)
            with open(os.path.join(ROOT, 'public', 'scenes', sid + '.json'), 'w', encoding='utf-8') as f:
                json.dump(_scene_json(meta), f, ensure_ascii=False, separators=(',', ':'))
        else:
            lib.bake_colors(rays=meta.get('ao_rays', 14))
        if thumbs or only_thumbs:
            tc = dict(mod.THUMB() if callable(mod.THUMB) else mod.THUMB)
            tc['water'] = meta.get('water', [])
            lib.render_thumb(os.path.join(ROOT, 'public', 'thumbs', sid + '.jpg'), **tc)
            print(f'[{sid}] 絵 {time.time() - t0:.1f}s', flush=True)
        print(f'[{sid}] できあがり {time.time() - t0:.1f}s', flush=True)


def _scene_json(meta):
    """Blender の座標(Z 上)で書いた値を three.js(Y 上)に直す"""
    out = dict(meta)
    sp = meta.get('speed', 1.0)
    out['path'] = [{'p': lib.to_three(k['p']), 'l': lib.to_three(k['l']), 'v': round(k.get('v', 40) * sp, 1)} for k in meta['path']]
    out['sun'] = lib.to_three(meta['sun'])
    out['focus'] = [lib.to_three(f) for f in meta['focus']]
    out['water'] = [dict(w, center=lib.to_three(w['center'])) for w in meta.get('water', [])]
    out['sparkle'] = [lib.to_three(p) for p in meta.get('sparkle', [])]
    out['lights'] = [lib.to_three(p) for p in meta.get('lights', [])]
    trees = {}
    for kind, items in lib.TREES.items():
        flat = []
        for (x, y, z, h, c) in items:
            p = lib.to_three((x, y, z))
            # 色は sRGB の 0〜255 に戻して小さく
            srgb = [round(255 * ((v * 12.92) if v <= 0.0031308 else (1.055 * v ** (1 / 2.4) - 0.055))) for v in c]
            flat += [round(p[0], 1), round(p[1], 1), round(p[2], 1), round(h, 1)] + srgb
        trees[kind] = flat
    out['trees'] = trees
    cl = meta.get('clouds')
    if cl and 'center' in cl:
        out['clouds'] = dict(cl, center=lib.to_three((cl['center'][0], cl['center'][1], 0)))
    return out


if __name__ == '__main__':
    main()
