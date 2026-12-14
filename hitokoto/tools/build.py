"""src/quotes.jsonl を確かめて quotes.json を作る。使い方: python3 hitokoto/tools/build.py
- 壊れた行・名言の本文が同じものは飛ばす
- 本文が80字を超えるものは飛ばす(どの大きさにも収まりにくいため)
- 並びは「長いもの・短いもの」がほどよく混ざるよう、元の順のまま(書き手が混ぜて書く)
"""
import json, os, re, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src", "quotes.jsonl")
OUT = os.path.join(ROOT, "quotes.json")

def norm(s):
    s = unicodedata.normalize("NFKC", s)
    return re.sub(r"[\s、。,.!?!?「」『』・ー—-]", "", s)

seen, quotes = set(), []
skip = {"壊れ": 0, "重複": 0, "長すぎ": 0}
for n, line in enumerate(open(SRC, encoding="utf-8"), 1):
    if not line.strip():
        continue
    try:
        q = json.loads(line)
        assert isinstance(q["text"], str) and q["text"].strip() and q["who"].strip()
    except Exception:
        skip["壊れ"] += 1
        print(f"  {n}行目: 壊れ")
        continue
    k = norm(q["text"])
    if k in seen:
        skip["重複"] += 1
        continue
    if len(q["text"]) > 80:
        skip["長すぎ"] += 1
        print(f"  {n}行目: 長すぎ ({len(q['text'])}字)")
        continue
    seen.add(k)
    quotes.append({key: q[key].strip() for key in ("text", "who", "source", "note") if q.get(key)})

json.dump({"version": 1, "quotes": quotes}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
lens = sorted(len(q["text"]) for q in quotes)
print(f"{len(quotes)}件 → quotes.json  とばした: {skip}")
if lens:
    print(f"長さ: 最短{lens[0]} 中央{lens[len(lens)//2]} 最長{lens[-1]}  30字以下 {sum(l<=30 for l in lens)}件")
