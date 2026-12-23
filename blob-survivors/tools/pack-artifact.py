"""Make a copy of dist/ that only uses file types a static artifact host serves.
.gltf(+.bin) are packed into GLB (external images stay as files); every .glb/.vrm becomes
<name>.<ext>.json holding the binary as one base64 string. The game reads these when built
with VITE_PACKED=1; a monster's .bin and .webp share one file (see src/core/assets.ts).  usage: python3 tools/pack-artifact.py dist dist-artifact"""
import base64, json, os, shutil, struct, sys

src, dst = sys.argv[1], sys.argv[2]
shutil.rmtree(dst, ignore_errors=True); shutil.copytree(src, dst)

def glb(js: dict, bin_: bytes) -> bytes:
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); bin_ += b'\0' * (-len(bin_) % 4)
    body = struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(bin_), 0x004E4942) + bin_
    return struct.pack('<III', 0x46546C67, 2, 12 + len(body)) + body

def pack(path: str, data: bytes):
    with open(path + '.json', 'w') as f: json.dump(base64.b64encode(data).decode(), f)

for root, _, files in os.walk(dst):
    for n in files:
        p = os.path.join(root, n)
        if n.endswith('.gltf'):
            js = json.load(open(p)); (buf,) = js['buffers']; bp = os.path.join(root, buf.pop('uri'))
            data = open(bp, 'rb').read(); buf['byteLength'] = len(data)
            pack(p, glb(js, data)); os.remove(p)
            if os.path.exists(bp): os.remove(bp)
        elif n.endswith('.bin') and os.path.basename(root) == 'mon2':
            w = p[:-4] + '.webp'; b64 = lambda f: base64.b64encode(open(f, 'rb').read()).decode()
            with open(p + '.json', 'w') as f: json.dump({'bin': b64(p), 'img': b64(w)}, f)
            os.remove(p); os.remove(w)
        elif n.endswith(('.glb', '.vrm')) or (n.endswith('.bin') and os.path.relpath(root, dst).replace(os.sep, '/') == 'assets/lite/vrm'):
            pack(p, open(p, 'rb').read()); os.remove(p)
print('ok')
