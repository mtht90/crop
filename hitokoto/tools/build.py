"""src/quotes.jsonl を確かめて(各行に mood: いやし/げんき が必要) quotes.json を作る。使い方: python3 hitokoto/tools/build.py
- 壊れた行・名言の本文が同じものは飛ばす
- 本文が80字を超えるものは飛ばす(どの大きさにも収まりにくいため)
- 同じ人の名言が続かないよう、決まった順(乱数の種を固定)でまぜる。足しても並びが大きく変わらないよう、本文から順番を決める
"""
import hashlib, json, os, re, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src", "quotes.jsonl")
OUT = os.path.join(ROOT, "quotes.json")

def norm(s):
    s = unicodedata.normalize("NFKC", s)
    return re.sub(r"[\s、。,.!?!?「」『』・ー—-]", "", s)

seen, quotes = set(), []
skip = {"壊れ": 0, "重複": 0, "長すぎ": 0}
MOODS = ("いやし", "げんき")
for n, line in enumerate(open(SRC, encoding="utf-8"), 1):
    if not line.strip():
        continue
    try:
        q = json.loads(line)
        assert isinstance(q["text"], str) and q["text"].strip() and q["who"].strip()
        assert q.get("mood") in MOODS, "mood は いやし か げんき"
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
    quotes.append({key: q[key].strip() for key in ("text", "who", "source", "note", "mood") if q.get(key)})

# まぜる: 本文のハッシュ順に並べ、同じ人が続いたら少し先の別の人と入れかえる
quotes.sort(key=lambda q: hashlib.md5(q["text"].encode()).hexdigest())
for i in range(1, len(quotes)):
    if quotes[i]["who"] == quotes[i - 1]["who"]:
        for j in range(i + 1, len(quotes)):
            if quotes[j]["who"] != quotes[i - 1]["who"] and (i + 1 >= len(quotes) or quotes[j]["who"] != quotes[i + 1]["who"]):
                quotes[i], quotes[j] = quotes[j], quotes[i]
                break
runs = sum(quotes[i]["who"] == quotes[i - 1]["who"] for i in range(1, len(quotes)))

json.dump({"version": 1, "quotes": quotes}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("  ".join(f"{m} {sum(q['mood'] == m for q in quotes)}件" for m in MOODS))
lens = sorted(len(q["text"]) for q in quotes)
print(f"{len(quotes)}件 → quotes.json  とばした: {skip}  同じ人の連続: {runs}")
if lens:
    print(f"長さ: 最短{lens[0]} 中央{lens[len(lens)//2]} 最長{lens[-1]}  30字以下 {sum(l<=30 for l in lens)}件")
