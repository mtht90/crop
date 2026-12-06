#!/usr/bin/env python3
"""ビルド後の dist/assets の units・portraits・sfx を 1 ファイルずつに束ねる(配信先のファイル数の上限対策)。

形式: JSON {名前: base64 の中身}(配信先が扱える種類にするため)。
"""
import base64, json, os, shutil, sys

DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "dist")
for d in ("units", "portraits", "sfx"):
    src = os.path.join(DIST, "assets", d)
    if not os.path.isdir(src):
        continue
    index, total = {}, 0
    for name in sorted(os.listdir(src)):
        b = open(os.path.join(src, name), "rb").read()
        index[name] = base64.b64encode(b).decode()
        total += len(b)
    with open(os.path.join(DIST, "assets", d + ".json"), "w") as f:
        json.dump(index, f, separators=(",", ":"))
    shutil.rmtree(src)
    print(f"{d}: {len(index)} files, {total / 1e6:.1f} MB")
