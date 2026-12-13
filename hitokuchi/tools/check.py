"""src/<file>.jsonl を検査する。使い方: python3 tools/check.py src/kanji.jsonl [...]
1行1件の JSON: {"title", "reading"?, "body", "example"?, "color"?, "date"?}
"""
import json, re, sys, unicodedata

def norm(t):
    t = unicodedata.normalize("NFKC", t).lower()
    return re.sub(r"[\s「」『』()()・、。!?!?〜~ー\-]", "", t)

def check(path):
    ok, bad, seen, dups, long_, errs = 0, 0, {}, [], [], []
    for n, line in enumerate(open(path, encoding="utf-8"), 1):
        line = line.strip()
        if not line:
            continue
        try:
            it = json.loads(line)
            assert isinstance(it.get("title"), str) and it["title"], "title がない"
            assert isinstance(it.get("body"), str) and it["body"], "body がない"
            for k in it:
                assert k in ("title", "reading", "body", "example", "color", "date"), f"知らない項目 {k}"
            if "color" in it:
                assert re.fullmatch(r"#[0-9a-fA-F]{6}", it["color"]), "color は #rrggbb"
            if "date" in it:
                assert re.fullmatch(r"(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])", it["date"]), "date は MM-DD"
        except Exception as e:
            bad += 1
            errs.append(f"  {n}行目: {e}")
            continue
        ok += 1
        k = norm(it["title"])
        if k in seen:
            dups.append(f"  {n}行目「{it['title']}」({seen[k]}行目と重複)")
        else:
            seen[k] = n
        if len(it["body"]) > 75:
            long_.append(f"  {n}行目「{it['title']}」{len(it['body'])}字")
    print(f"{path}: {ok}件 OK / 壊れた行 {bad} / 重複 {len(dups)} / 本文75字超 {len(long_)}")
    for x in (errs + dups + long_)[:30]:
        print(x)
    return bad == 0

if __name__ == "__main__":
    good = all([check(p) for p in sys.argv[1:]])
    sys.exit(0 if good else 1)
