#!/usr/bin/env python3
"""ビルド後の dist/assets の素材フォルダを、小さめのファイルに束ねる(配信先のファイル数と大きさの上限対策)。

形式: JSON {名前: base64 の中身}。1 つは元の大きさで約 4MB まで(base64 で約 5.5MB)。
一覧は assets/packs.json (["world-0.json", ...])。
"""
import base64, json, os, shutil, sys

DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "dist")
LIMIT = 4_000_000
chunks = []
for d in ("units", "portraits", "sfx", "ext", "world"):
    src = os.path.join(DIST, "assets", d)
    if not os.path.isdir(src):
        continue
    names = sorted(os.path.relpath(os.path.join(r, f), src) for r, _, fs in os.walk(src) for f in fs)
    parts, cur, size, total = [], {}, 0, 0
    for name in names:
        b = open(os.path.join(src, name), "rb").read()
        if cur and size + len(b) > LIMIT:
            parts.append(cur)
            cur, size = {}, 0
        cur[d + "/" + name] = base64.b64encode(b).decode()
        size += len(b)
        total += len(b)
    if cur:
        parts.append(cur)
    for i, part in enumerate(parts):
        fn = f"{d}-{i}.json"
        with open(os.path.join(DIST, "assets", fn), "w") as f:
            json.dump(part, f, separators=(",", ":"))
        chunks.append(fn)
    shutil.rmtree(src)
    print(f"{d}: {len(names)} files, {total / 1e6:.1f} MB, {len(parts)} parts")
with open(os.path.join(DIST, "assets", "packs.json"), "w") as f:
    json.dump(chunks, f)
