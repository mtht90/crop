#!/usr/bin/env python3
"""収録キャラ(再配布してよい VRM)を取ってきて、テクスチャを縮めて public/vrm/ に置く。

使い方: python3 scripts/fetch_vrms.py   (Pillow が必要)
VRM の中のライセンス情報(meta)を読んで、再配布できないものは置かない。
"""
import json, os, struct, subprocess, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'vrm')
CACHE = os.path.join(HERE, '..', '.vrm-cache')

MADJIN = 'https://raw.githubusercontent.com/madjin/vrm-samples/master/'
SPEC = 'https://raw.githubusercontent.com/vrm-c/vrm-specification/master/samples/'
# (ファイル名, 表示名, 取ってくる場所, 出どころの説明)
MODELS = [
    ('Sendagaya_Shino', '千駄ヶ谷 篠', MADJIN + 'vroid/beta/Sendagaya_Shino.vrm', 'VRoid Studio サンプル'),
    ('Sendagaya_Shibu', '千駄ヶ谷 渋', MADJIN + 'vroid/beta/Sendagaya_Shibu.vrm', 'VRoid Studio サンプル'),
    ('Sakurada_Fumiriya', '桜田 フミリヤ', MADJIN + 'vroid/beta/Sakurada_Fumiriya.vrm', 'VRoid Studio サンプル'),
    ('Vita', 'ヴィータ', MADJIN + 'vroid/beta/Vita.vrm', 'VRoid Studio サンプル'),
    ('Vivi', 'ヴィヴィ', MADJIN + 'vroid/beta/Vivi.vrm', 'VRoid Studio サンプル'),
    ('Victoria_Rubin', 'ヴィクトリア・ルビン', MADJIN + 'vroid/beta/Victoria_Rubin.vrm', 'VRoid Studio サンプル'),
    ('Darkness_Shibu', 'ダークネス渋', MADJIN + 'vroid/beta/Darkness_Shibu.vrm', 'VRoid Studio サンプル'),
    ('HairSample_Female', 'ヘアサンプル(女性)', MADJIN + 'vroid/beta/HairSample_Female.vrm', 'VRoid Studio サンプル'),
    ('HairSample_Male', 'ヘアサンプル(男性)', MADJIN + 'vroid/beta/HairSample_Male.vrm', 'VRoid Studio サンプル'),
    ('Seed-san', 'Seed-san', SPEC + 'Seed-san/vrm/Seed-san.vrm', 'VRM コンソーシアム サンプル'),
    ('VRM1_Constraint_Twist_Sample', 'VRM1 サンプル', SPEC + 'VRM1_Constraint_Twist_Sample/vrm/VRM1_Constraint_Twist_Sample.vrm', 'VRM コンソーシアム サンプル'),
    ('Avatar_Orion', 'Orion', MADJIN + 'Avatar_Orion.vrm', '100Avatars / ToxSam'),
    ('cryptovoxels', 'クリプトボクセル', MADJIN + 'cryptovoxels.vrm', 'VRoid Hub'),
]


def meta(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    ext = json.loads(b[20:20 + n]).get('extensions', {})
    if 'VRMC_vrm' in ext:
        m = ext['VRMC_vrm']['meta']
        ok = bool(m.get('allowRedistribution'))
        credit = m.get('creditNotation') == 'required'
        return ok, {'license': m.get('licenseUrl', ''), 'author': ', '.join(m.get('authors', [])),
                    'copyright': m.get('copyrightInformation', ''), 'credit': credit}
    m = ext['VRM']['meta']
    lic = m.get('licenseName', '')
    other = m.get('otherPermissionUrl', '') or m.get('otherLicenseUrl', '') or ''
    ok = lic.startswith('CC0') or lic.startswith('CC_BY') and 'ND' not in lic or 'redistribution=allow' in other
    return ok, {'license': lic if lic != 'Other' else other, 'author': m.get('author', ''), 'copyright': '', 'credit': 'credit=unnecessary' not in other and lic != 'CC0'}


def thumbnail(path, dst):
    """VRM の中のサムネイル画像を取り出して、小さくして保存する"""
    import io
    from PIL import Image
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    ext = j.get('extensions', {})
    if 'VRMC_vrm' in ext:
        img = ext['VRMC_vrm']['meta'].get('thumbnailImage')
    else:
        tex = ext['VRM']['meta'].get('texture')
        img = j['textures'][tex]['source'] if tex is not None and tex >= 0 else None
    if img is None:
        return False
    bv = j['bufferViews'][j['images'][img]['bufferView']]
    start = 20 + n + 8 + bv.get('byteOffset', 0)
    im = Image.open(io.BytesIO(b[start:start + bv['byteLength']])).convert('RGB')
    im.thumbnail((256, 256))
    im.save(dst, 'JPEG', quality=85)
    return True


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(CACHE, exist_ok=True)
    index = []
    for name, label, url, source in MODELS:
        raw = os.path.join(CACHE, name + '.vrm')
        if not os.path.exists(raw):
            print('download', url)
            urllib.request.urlretrieve(url, raw)
        ok, info = meta(raw)
        if not ok:
            print('skip (再配布不可):', name, info)
            continue
        dst = os.path.join(OUT, name + '.vrm')
        if not os.path.exists(dst):
            subprocess.check_call([sys.executable, os.path.join(HERE, 'compact_vrm.py'), raw, dst])
        thumb = name + '.jpg'
        has_thumb = thumbnail(raw, os.path.join(OUT, thumb))
        index.append({'file': name + '.vrm', 'thumb': thumb if has_thumb else '', 'name': label, 'source': source, 'url': url, **info})
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(len(index), 'models')


main()
