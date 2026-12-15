#!/usr/bin/env python3
"""オンラインのキャラ一覧(Open Source Avatars に載っている CC0 の VRM)を src/gallery.json にまとめる。

使い方: python3 scripts/make_gallery.py
一覧は https://github.com/ToxSam/open-source-avatars(CC0)から。CC0 のコレクションだけ入れる。
"""
import json, os, urllib.request

BASE = 'https://raw.githubusercontent.com/ToxSam/open-source-avatars/main/data/'
HERE = os.path.dirname(os.path.abspath(__file__))
# 見せる順。名前は日本語の見出し
WANT = {
    '100Avatars R1': '100Avatars 第1弾',
    '100Avatars R2': '100Avatars 第2弾',
    '100Avatars R3': '100Avatars 第3弾',
    'Xmas Chibis': 'クリスマスちびキャラ',
    'Halloween Rising': 'ハロウィン',
    'NeonGlitch86 Collection': 'NeonGlitch86',
    'ToxSam': 'ToxSam',
    'Grifters Squaddies': 'Grifters Squaddies',
}


def get(path):
    with urllib.request.urlopen(BASE + path) as r:
        return json.load(r)


projects = get('projects.json')
cols = []
for p in projects:
    if p['name'] not in WANT or p.get('license') != 'CC0':
        continue
    items = []
    for a in get(p['avatar_data_file']):
        url = a.get('model_file_url')
        if not url or a.get('format', 'VRM') != 'VRM' or a.get('is_draft'):
            continue
        items.append([a['name'], url, a.get('thumbnail_url') or ''])
    cols.append({'name': WANT[p['name']], 'orig': p['name'], 'license': 'CC0', 'items': items})
cols.sort(key=lambda c: list(WANT).index(c['orig']))
json.dump(cols, open(os.path.join(HERE, '..', 'src', 'gallery.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print([(c['name'], len(c['items'])) for c in cols], sum(len(c['items']) for c in cols))
