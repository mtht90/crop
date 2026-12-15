import json, re, collections, sys
A = json.load(open(sys.argv[1]))
by = collections.defaultdict(list)
for a in A:
    if a['dataType'] in ('Material',):
        by[re.sub(r'\d.*', '', a['assetId'])].append(a)
pick = []
for cat, lst in by.items():
    n = len(lst)
    k = 3 if n >= 40 else 2 if n >= 10 else 1
    pick += [x['assetId'] for x in lst[:k]]
# decals / atlases (need alpha -> PNG)
for t, k in (('Decal', 16), ('Atlas', 16)):
    pick += [a['assetId'] for a in A if a['dataType'] == t][:k]
print('\n'.join(pick))
