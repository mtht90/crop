"""Half-size textures for phones and tablets (public/assets/lite), same maths as the first GPU mip level.
Effects, nature and ice textures become files of the same name; avatar images go to lite/vrm/<id>.bin:
uint32 LE header length, JSON {imageIndex: [offset, length]}, then the WebP bytes.  usage: python3 tools/make_lite.py [avatar ids...]
With ids only those avatars are written."""
import glob, io, json, os, struct, sys
import numpy as np
from PIL import Image

A = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets'); L = os.path.join(A, 'lite')

def half(im: Image.Image) -> bytes:
    im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB'); a = np.asarray(im, np.float32); h, w = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
    a = a[:h, :w].reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3)); o = io.BytesIO()
    Image.fromarray((a + .5).clip(0, 255).astype(np.uint8), im.mode).save(o, 'WEBP', quality=92, method=6, exact=True); return o.getvalue()

files = [f for p in ('fx/cel/*.webp', 'fx/soft/*.webp', 'fx/particles.webp', 'fx/line/*.webp', 'fx/ice_*.webp', 'nature/*.webp') for f in glob.glob(os.path.join(A, p)) if len(sys.argv) < 2]
for f in files:
    d = os.path.join(L, os.path.relpath(f, A)); os.makedirs(os.path.dirname(d), exist_ok=True); open(d, 'wb').write(half(Image.open(f)))
os.makedirs(os.path.join(L, 'vrm'), exist_ok=True)
for f in glob.glob(os.path.join(A, 'vrm', '*.vrm')):
    if len(sys.argv) > 1 and os.path.basename(f)[:-4] not in sys.argv[1:]: continue
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bin_ = b[28 + n:]; head, body = {}, b''
    for i, im in enumerate(j['images']):
        v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0); I = Image.open(io.BytesIO(bin_[o:o + v['byteLength']]))
        if max(I.size) <= 256: continue
        w = half(I); head[i] = [len(body), len(w)]; body += w
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 4)
    open(os.path.join(L, 'vrm', os.path.basename(f)[:-4] + '.bin'), 'wb').write(struct.pack('<I', len(h)) + h + body)
print(len(files), 'textures')
