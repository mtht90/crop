"""日本語フォント(Fontsource の分割 woff2)を、アプリで使う文字だけに絞って 1 つの woff2 にする。

  pip install fonttools brotli
  npm pack @fontsource/zen-kaku-gothic-new && tar xzf fontsource-zen-kaku-gothic-new-*.tgz
  python3 scripts/build-font.py package/files zen-kaku-gothic-new ZenKakuGothicNew 400:Regular,500:Medium,700:Bold

かな・カナ・英数字は全部、漢字はソースの中で使っているものだけ入れる
(ユーザーが入力したほかの漢字は Yu Gothic UI で表示される)。
"""
import glob, io, os, sys, tempfile
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger

src_dir, slug, out_name, weights_arg = sys.argv[1:5]
weights = [(int(w), n) for w, n in (x.split(':') for x in weights_arg.split(','))]
root = os.path.join(os.path.dirname(__file__), '..')
out_dir = os.path.join(root, 'assets', 'fonts')

text = set()
for pat in ['src/**/*.js', 'src/**/*.html']:
    for f in glob.glob(os.path.join(root, pat), recursive=True):
        text |= set(open(f, encoding='utf-8').read())
for a, b in [(0x20, 0x7e), (0x3000, 0x30ff), (0xff01, 0xff5e), (0x2010, 0x2026)]:
    text |= {chr(c) for c in range(a, b + 1)}
text |= set('〜・♪…♡☆★→←↑↓×÷°％')
codepoints = {ord(c) for c in text if ord(c) >= 0x20}

for weight, name in weights:
    parts = []
    for f in sorted(glob.glob(os.path.join(src_dir, f'{slug}-*-{weight}-normal.woff2'))):
        font = TTFont(f)
        have = set(font.getBestCmap().keys()) & codepoints
        if not have:
            continue
        opts = subset.Options()
        opts.layout_features = ['*']
        opts.name_IDs = ['*']
        opts.notdef_outline = True
        s = subset.Subsetter(opts)
        s.populate(unicodes=have)
        s.subset(font)
        font.flavor = None
        buf = io.BytesIO()
        font.save(buf)
        path = os.path.join(tempfile.gettempdir(), f'zm-part-{weight}-{len(parts)}.ttf')
        open(path, 'wb').write(buf.getvalue())
        parts.append(path)
    merged = Merger(options=subset.Options()).merge(parts) if len(parts) > 1 else TTFont(parts[0])
    merged.flavor = 'woff2'
    out = os.path.join(out_dir, f'{out_name}-{name}.woff2')
    merged.save(out)
    print(out, len(parts), 'parts', os.path.getsize(out) // 1024, 'KB', len(merged.getBestCmap()), 'chars')
