"""アーティファクト版を dist-artifact/ に作る。
アーティファクトは 1 回の公開が 64MB までなので、同梱キャラを数体にしぼる。
使い方: python3 scripts/build_artifact.py"""
import json, os, shutil, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'dist-artifact')
KEEP = ['Sendagaya_Shino', 'Vita', 'Victoria_Rubin', 'Sakurada_Fumiriya', 'Seed-san',
        'VRM1_Constraint_Twist_Sample', 'Avatar_Orion', 'cryptovoxels']
LIMIT = 60 * 1024 * 1024

subprocess.check_call('npx tsc --noEmit && npx vite build --mode artifact --outDir dist-artifact --emptyOutDir',
                      shell=True, cwd=ROOT)
vdir = os.path.join(OUT, 'vrm')
index = json.load(open(os.path.join(vdir, 'index.json'), encoding='utf-8'))
index = [m for m in index if os.path.splitext(m['file'])[0] in KEEP]
keep = {m['file'] for m in index} | {m['thumb'] for m in index if m.get('thumb')} | {'index.json'}
for f in os.listdir(vdir):
    if f not in keep:
        os.remove(os.path.join(vdir, f))
# アーティファクトには .vrm をページの一部として置けないので、asset として上げた場所を書きこむ
# (.artifact.json = {"slug": ..., "assets": {"<file>.vrm": "/_blob/..."}}。公開するたびに更新)
meta_path = os.path.join(ROOT, '.artifact.json')
meta = json.load(open(meta_path, encoding='utf-8')) if os.path.exists(meta_path) else {}
for m in index:
    src = meta.get('assets', {}).get(m['file'])
    if src:
        m['src'] = src
        os.remove(os.path.join(vdir, m['file']))
json.dump(index, open(os.path.join(vdir, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(OUT) for f in fs)
print(len(index), 'models,', total // 1024 // 1024, 'MB')
assert total < LIMIT, 'アーティファクトの上限を超えています'
