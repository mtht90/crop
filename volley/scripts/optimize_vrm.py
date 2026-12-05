#!/usr/bin/env python3
"""VRM(.vrm / GLB)のテクスチャを縮小して、スマホ向けに軽くする。

VRMの拡張情報(VRM / VRMC_*)はそのまま残し、画像だけを差し替えてバッファを詰め直す。
使い方: python3 scripts/optimize_vrm.py 入力.vrm 出力.vrm [最大サイズ=512]
必要: Pillow (pip install pillow)
"""
import io
import json
import struct
import sys

from PIL import Image


def pad4(b: bytes, fill: bytes = b"\0") -> bytes:
    return b + fill * ((4 - len(b) % 4) % 4)


def main(src: str, dst: str, max_size: int) -> None:
    raw = open(src, "rb").read()
    magic, _version, _length = struct.unpack("<III", raw[:12])
    assert magic == 0x46546C67, "GLB(VRM)ではありません"
    json_len, json_type = struct.unpack("<II", raw[12:20])
    assert json_type == 0x4E4F534A
    gltf = json.loads(raw[20 : 20 + json_len])
    bin_start = 20 + json_len
    bin_len, bin_type = struct.unpack("<II", raw[bin_start : bin_start + 8])
    assert bin_type == 0x004E4942
    bin_data = raw[bin_start + 8 : bin_start + 8 + bin_len]

    views = gltf["bufferViews"]
    chunks = [bin_data[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]] for v in views]

    for img in gltf.get("images", []):
        i = img.get("bufferView")
        if i is None:
            continue
        im = Image.open(io.BytesIO(chunks[i]))
        if max(im.size) <= max_size:
            continue
        scale = max_size / max(im.size)
        im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, format="PNG", optimize=True)
        chunks[i] = out.getvalue()
        img["mimeType"] = "image/png"

    # バッファを詰め直す
    new_bin = b""
    for v, c in zip(views, chunks):
        new_bin = pad4(new_bin)
        v["byteOffset"] = len(new_bin)
        v["byteLength"] = len(c)
        new_bin += c
    new_bin = pad4(new_bin)
    gltf["buffers"][0]["byteLength"] = len(new_bin)

    j = pad4(json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), b" ")
    total = 12 + 8 + len(j) + 8 + len(new_bin)
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(j), 0x4E4F534A) + j)
        f.write(struct.pack("<II", len(new_bin), 0x004E4942) + new_bin)
    print(f"{src} {len(raw) / 1e6:.1f}MB -> {dst} {total / 1e6:.1f}MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 512)
