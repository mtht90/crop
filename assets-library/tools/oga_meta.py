import json, re, sys, html, urllib.request, concurrent.futures as cf, time

lines = [l.split() for l in open(sys.argv[1]) if l.strip()]
out = sys.argv[2]
TYPES = {'9': '2d', '10': '3d', '12': 'music', '13': 'sfx', '14': 'texture'}

def get(url):
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'asset-catalog-script/1.0'})
            return urllib.request.urlopen(req, timeout=40).read().decode('utf-8', 'replace')
        except Exception as e:
            time.sleep(2 + i * 3)
    return ''

def parse(t, slug):
    h = get('https://opengameart.org/content/' + slug)
    if not h:
        return None
    title = re.search(r'<h2[^>]*property="dc:title"[^>]*>(.*?)</h2>', h, re.S) or re.search(r'<title>(.*?)\|', h)
    title = html.unescape(re.sub('<[^>]+>', '', title.group(1)).strip()) if title else slug
    lic = sorted(set(html.unescape(x).strip() for x in re.findall(r"license-name'>([^<]+)", h)))
    author = re.findall(r"<span class='username'><a href=\"/users/[^\"]+\">([^<]+)</a>", h)
    author = author[0] if author else ''
    files = []
    for m in re.finditer(r'<span class="file">.*?href="(https://opengameart.org/sites/default/files/[^"]+)"(?: type="[^"]*?length=(\d+)")?[^>]*>([^<]+)</a>', h):
        files.append({'url': m.group(1), 'name': html.unescape(m.group(3)), 'size': int(m.group(2) or 0)})
    if not files:
        for u in sorted(set(re.findall(r'href="(https://opengameart.org/sites/default/files/(?!styles|css|js|preview|license)[^"]+)"', h))):
            files.append({'url': u, 'name': u.rsplit('/', 1)[1], 'size': ''})
    imgs = re.findall(r'(https://opengameart.org/sites/default/files/styles/medium/public/[^"?\x27]+)', h)
    prev = imgs[0] if imgs else ''
    fav = re.search(r'Favorites:\s*</div>\s*<div[^>]*>\s*(\d+)', h)
    return {'type': TYPES.get(t, t), 'slug': slug, 'title': title, 'license': lic, 'author': author,
            'files': files, 'preview': prev, 'page': 'https://opengameart.org/content/' + slug}

res = []
with cf.ThreadPoolExecutor(6) as ex:
    for r in ex.map(lambda a: parse(*a), lines):
        if r:
            res.append(r)
json.dump(res, open(out, 'w'), ensure_ascii=False, indent=1)
print(len(res))
