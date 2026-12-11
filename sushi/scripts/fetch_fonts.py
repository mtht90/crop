# 画面に出る文字だけを含む M PLUS Rounded 1c(500 / 800)を Google Fonts から取ってくる
# 使い方: python3 scripts/fetch_fonts.py(index.html と src/*.ts の文字を集める)
import glob
import re
import urllib.parse
import urllib.request

txt = ''
for f in ['index.html'] + glob.glob('src/*.ts'):
    txt += open(f, encoding='utf-8').read()
chars = ''.join(sorted(set(c for c in txt + '0123456789,+×.!?:・ー…' if ord(c) > 32)))
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'
for w in (500, 800):
    url = 'https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@%d&text=%s' % (w, urllib.parse.quote(chars))
    css = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA})).read().decode()
    font_url = re.search(r'url\((https://fonts\.gstatic\.com[^)]*)\)', css).group(1)
    data = urllib.request.urlopen(urllib.request.Request(font_url, headers={'User-Agent': UA})).read()
    open('public/fonts/mplus-rounded-%d.woff2' % w, 'wb').write(data)
    print(w, len(data), 'bytes')
