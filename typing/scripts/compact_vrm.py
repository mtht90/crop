# VRM(glb) のテクスチャを最大 MAX px に縮めて PNG を圧縮しなおす。ほかのデータはそのまま。
import json, struct, io, sys
from PIL import Image
MAX = 1024
def compact(src, dst):
    b = open(src, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    bin_start = 20 + jl + 8
    binl = struct.unpack('<I', b[20 + jl:24 + jl])[0]
    binb = b[bin_start:bin_start + binl]
    repl = {}
    for im in j.get('images', []):
        if 'bufferView' not in im: continue
        bv = j['bufferViews'][im['bufferView']]
        o = bv.get('byteOffset', 0)
        data = binb[o:o + bv['byteLength']]
        I = Image.open(io.BytesIO(data))
        if max(I.size) > MAX:
            r = MAX / max(I.size)
            I = I.resize((max(1, round(I.size[0] * r)), max(1, round(I.size[1] * r))), Image.LANCZOS)
        out = io.BytesIO()
        if I.mode not in ('RGBA', 'RGB', 'L', 'LA'): I = I.convert('RGBA')
        I.save(out, 'PNG', optimize=True)
        nd = out.getvalue()
        if len(nd) < len(data):
            repl[im['bufferView']] = nd
            im['mimeType'] = 'image/png'
    nb = bytearray()
    for i, bv in enumerate(j['bufferViews']):
        o = bv.get('byteOffset', 0)
        data = repl.get(i, binb[o:o + bv['byteLength']])
        while len(nb) % 16: nb.append(0)
        bv['byteOffset'] = len(nb)
        bv['byteLength'] = len(data)
        nb += data
    while len(nb) % 4: nb.append(0)
    j['buffers'][0]['byteLength'] = len(nb)
    js = json.dumps(j, ensure_ascii=False, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    total = 12 + 8 + len(js) + 8 + len(nb)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js)
        f.write(struct.pack('<I4s', len(nb), b'BIN\x00')); f.write(nb)
    print(src, len(b) // 1024, 'KB ->', total // 1024, 'KB')
if __name__ == "__main__":
    compact(sys.argv[1], sys.argv[2])
