"""src/*.jsonl をまとめて items.json を作る。使い方: python3 tools/build.py
- 壊れた行は飛ばす(件数を表示)
- 見出しが同じものは全ジャンル通して最初の1件だけ残す
- 「今日は何の日」は同じ日付なら最初の1件だけ
- ジャンルが偏らないよう、各ジャンルを全体に均等にちらして並べる(ジャンル内の順番は保つ)
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from genres import GENRES
from check import norm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
seen, dates, per = set(), set(), {}
skipped = {"壊れ": 0, "重複": 0, "日付重複": 0}
for genre, f in GENRES:
    path = os.path.join(ROOT, "src", f + ".jsonl")
    rows = []
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            if not line.strip():
                continue
            try:
                it = json.loads(line)
                assert it["title"] and it["body"]
            except Exception:
                skipped["壊れ"] += 1
                continue
            k = norm(it["title"])
            if k in seen:
                skipped["重複"] += 1
                continue
            if it.get("date"):
                if it["date"] in dates:
                    skipped["日付重複"] += 1
                    continue
                dates.add(it["date"])
            seen.add(k)
            out = {"genre": genre}
            out.update({k2: it[k2] for k2 in ("title", "reading", "body", "example", "color", "date") if it.get(k2)})
            rows.append(out)
    per[genre] = rows

# 均等にちらす: ジャンル g の i 番目に (i + オフセット) / 件数 の位置を与えて並べる
keyed = []
for gi, (genre, _) in enumerate(GENRES):
    rows = per[genre]
    n = len(rows)
    for i, it in enumerate(rows):
        keyed.append(((i + (gi + 0.5) / len(GENRES)) / n, gi, it))
keyed.sort(key=lambda x: (x[0], x[1]))
items = [k[2] for k in keyed]

# 同じジャンルが2つ続いたら、少し先の別ジャンルと入れかえる
for i in range(1, len(items)):
    if items[i]["genre"] == items[i - 1]["genre"]:
        for j in range(i + 1, min(i + 40, len(items))):
            if items[j]["genre"] != items[i - 1]["genre"] and (i + 1 >= len(items) or items[j]["genre"] != items[i + 1]["genre"]):
                items[i], items[j] = items[j], items[i]
                break

json.dump({"version": 3, "items": items}, open(os.path.join(ROOT, "items.json"), "w", encoding="utf-8"),
          ensure_ascii=False, separators=(",", ":"))
size = os.path.getsize(os.path.join(ROOT, "items.json"))
print(f"items.json: {len(items)}件 / {size/1024:.0f}KB / 飛ばした: {skipped}")
for genre, _ in GENRES:
    print(f"  {genre}: {len(per[genre])}")
