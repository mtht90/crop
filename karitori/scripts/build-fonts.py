# ゲームで使う文字だけを抜き出したフォントを作る(どちらも SIL OFL 1.1)
# 使い方: python3 scripts/build-fonts.py   (pip install fonttools brotli が必要。文字を足したら作り直す)
import glob, os, re, subprocess, urllib.request
from fontTools import subset
from fontTools.ttLib import TTFont
FONTS = {'dela': 'Dela+Gothic+One', 'tektur': 'Tektur:wght@800', 'mplus': 'M+PLUS+Rounded+1c:wght@700', 'noto': 'Noto+Sans+JP:wght@900', 'goldman': 'Goldman:wght@700', 'mochiy': 'Mochiy+Pop+One', 'lilita': 'Lilita+One', 'seed': 'LINE+Seed+JP:wght@800', 'reggae': 'Reggae+One', 'bungee': 'Bungee', 'potta': 'Potta+One'}
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); os.chdir(root)
text = ''.join(re.sub(r'^\s*(//|/\*\*)[^\n]*', '', open(f, encoding='utf8').read(), flags=re.M) if f != 'src/items.ts' else '' for f in glob.glob('src/**/*.ts', recursive=True) + ['index.html'])
chars = {c for c in text if ord(c) >= 32} | {chr(c) for c in range(32, 127)} | set('0123456789×+,.%万億兆京垓')
os.makedirs('public/fonts', exist_ok=True)
for name, fam in FONTS.items():
    css = subprocess.run(['curl', '-sf', 'https://fonts.googleapis.com/css2?family=' + fam], capture_output=True, text=True, check=True).stdout
    url = re.search(r'https://[^)]*\.ttf', css).group(0)
    tmp = f'/tmp/{name}.ttf'
    subprocess.run(['curl', '-sf', '-o', tmp, url], check=True)
    f = TTFont(tmp)
    miss = sorted(c for c in chars if ord(c) not in f.getBestCmap() and ord(c) > 126)
    if miss and name not in ('tektur', 'goldman', 'lilita', 'bungee'): print(name, 'にない文字:', ''.join(miss))
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['*']
    s = subset.Subsetter(o); s.populate(text=''.join(chars)); s.subset(f)
    f.flavor = 'woff2'; f.save(f'public/fonts/{name}.woff2')
    print(name, os.path.getsize(f'public/fonts/{name}.woff2'), 'バイト')
