#!/usr/bin/env python3
"""VRM(.vrm / GLB)のテクスチャを縮小して、スマホ向けに軽くする。

VRMの拡張情報(VRM / VRMC_*)はそのまま残し、画像だけを差し替えてバッファを詰め直す。
使い方: python3 scripts/optimize_vrm.py 入力.vrm 出力.vrm [最大サイズ=512] [--jpeg]
  --jpeg: 不透明の材質だけが使う画像を JPEG にする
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

    # 半透明の材質が使う画像(=アルファが要る画像)を調べる
    tex_img = {t_i: t.get("source") for t_i, t in enumerate(gltf.get("textures", []))}
    need_alpha = set()
    for m in gltf.get("materials", []):
        if m.get("alphaMode", "OPAQUE") == "OPAQUE":
            continue
        for ref in json.dumps(m).split('"index":')[1:]:
            k = int(ref.split(",")[0].split("}")[0])
            if k in tex_img:
                need_alpha.add(tex_img[k])
    # VRM 0.x の MToon は materialProperties 側で半透明を指定する
    for mp in gltf.get("extensions", {}).get("VRM", {}).get("materialProperties", []):
        if mp.get("floatProperties", {}).get("_BlendMode", 0) > 0:
            for k in mp.get("textureProperties", {}).values():
                if k in tex_img:
                    need_alpha.add(tex_img[k])

    for ii, img in enumerate(gltf.get("images", [])):
        i = img.get("bufferView")
        if i is None:
            continue
        im = Image.open(io.BytesIO(chunks[i]))
        if max(im.size) > max_size:
            scale = max_size / max(im.size)
            im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
        out = io.BytesIO()
        opaque = im.mode in ("RGB", "L") or (im.mode == "RGBA" and im.getchannel("A").getextrema()[0] == 255)
        if JPEG and ii not in need_alpha and (opaque or im.mode in ("RGBA", "LA", "P")) and "thumb" not in (img.get("name") or "").lower():
            # 不透明として使われる画像は JPEG にする(小さくなる)
            im.convert("RGB").save(out, format="JPEG", quality=90, optimize=True)
            img["mimeType"] = "image/jpeg"
        else:
            im.save(out, format="PNG", optimize=True)
            img["mimeType"] = "image/png"
        if len(out.getvalue()) < len(chunks[i]) or img["mimeType"] == "image/jpeg":
            chunks[i] = out.getvalue()
        else:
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


JPEG = "--jpeg" in sys.argv
if JPEG:
    sys.argv.remove("--jpeg")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 512)
