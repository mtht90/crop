"""決めた案の値段を src/data.ts に入れる: python3 scripts/apply-prices.py 案.json (C: id→値段, P: 作物7つの値段)"""
import json, re, sys
d = json.load(open(sys.argv[1])); C, P = d['C'], d['P']; f = 'src/data.ts'; s = open(f).read(); n = 0
out = []
for l in s.split('\n'):
    m = re.match(r"    \['(\w+)', -?\d+, -?\d+, '", l)
    if m and m[1] in C:
        l, k = re.subn(r"(\}, )\d+(, 1)?\],$", lambda q: f"{q[1]}{C[m[1]]}{q[2] or ''}],", l); assert k == 1, l; n += 1
        c = re.match(r'c([1-6])$', m[1])
        if c: l, k = re.subn(r"'\$[\d,]+ /", f"'${P[int(c[1])]:,} /", l); assert k == 1, l
    m = re.match(r"  \{ id: '(\w+)', name", l)
    if m: i = ['carrot', 'wheat', 'onion', 'potato', 'tomato', 'corn', 'pumpkin'].index(m[1]); l, k = re.subn(r'price: \d+', f'price: {P[i]}', l); assert k == 1
    out.append(l)
assert n == len(C), (n, len(C)); open(f, 'w').write('\n'.join(out)); print(n, '個')
