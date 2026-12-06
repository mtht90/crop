#!/usr/bin/env python3
"""Wesnoth の units/*.cfg と units.cfg(移動タイプ)、po/wesnoth-units/ja.po を読み、
ユニットの素データ(英日名・説明・能力値・攻撃・特殊能力・耐性・昇格先・画像)を JSON にする。
WML のごく一部(タグ・属性・マクロ名)だけを読む簡易パーサ。"""
import json, os, re, sys

WES = sys.argv[1] if len(sys.argv) > 1 else "/home/user/wesnoth/wesnoth"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/dev/stdout"
CORE = os.path.join(WES, "data/core")

def load_po(path):
    tr, msgid, msgstr, mode, ctx = {}, None, None, None, None
    def flush():
        if msgid and msgstr:
            tr[msgid] = msgstr
    for line in open(path, encoding="utf-8"):
        line = line.rstrip("\n")
        if line.startswith("#"):
            continue
        if line.startswith("msgctxt"):
            flush(); msgid = msgstr = None; mode = "ctx"
        elif line.startswith("msgid "):
            if mode != "ctx":
                flush()
            msgid, msgstr, mode = json.loads(line[6:]), None, "id"
        elif line.startswith("msgstr "):
            msgstr, mode = json.loads(line[7:]), "str"
        elif line.startswith('"'):
            s = json.loads(line)
            if mode == "id": msgid += s
            elif mode == "str": msgstr += s
    flush()
    return tr

def parse(text):
    """WML を入れ子の dict に。属性は文字列、子タグは {tag: [dict...]}、マクロ呼び出しは '__macros' に名前を貯める。"""
    root = {"__children": {}, "__macros": []}
    stack = [root]
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        raw = lines[i]; i += 1
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^\[(/?)([+]?)([a-z_0-9]+)\]", line)
        if m:
            close, plus, tag = m.groups()
            if close:
                if len(stack) > 1:
                    stack.pop()
            else:
                node = {"__children": {}, "__macros": [], "__tag": tag}
                stack[-1]["__children"].setdefault(tag, []).append(node)
                stack.append(node)
            continue
        if line.startswith("{"):
            name = re.match(r"\{([A-Za-z_0-9:]+)", line)
            if name:
                stack[-1]["__macros"].append(name.group(1))
            continue
        m = re.match(r"^([a-z_0-9,]+)\s*=\s*(.*)$", line)
        if m:
            key, val = m.groups()
            # 複数行の文字列
            if val.count('"') % 2 == 1:
                buf = [val]
                while i < len(lines):
                    nxt = lines[i]; i += 1
                    buf.append(nxt)
                    if nxt.count('"') % 2 == 1:
                        break
                val = "\n".join(buf)
            val = re.sub(r"\s+#.*$", "", val) if not val.startswith(("_", '"')) else val
            stack[-1][key] = val
    return root

def local_defines(text):
    """ファイル内の 1 行だけの #define(画像パス用など)を展開する。"""
    defs = {}
    for m in re.finditer(r"^#define ([A-Z_0-9]+)[ \t]*\n(.*?)#enddef", text, re.S | re.M):
        body = m.group(2).strip()
        if "\n" not in body:
            defs[m.group(1)] = body
    for k, v in defs.items():
        text = text.replace("{" + k + "}", v)
    return text

def expand_frames(img):
    """'a-[1~3,2].png:100' のような画像指定をファイル名の列に展開する。"""
    if not img: return []
    img = unquote(img).split(":")[0]
    img = re.sub(r"~[A-Z]+\([^)]*\)", "", img)
    img = re.sub(r"\{[A-Z_0-9]+\}", "", img)
    m = re.search(r"\[([^\]]+)\]", img)
    if not m: return [img]
    out = []
    for part in m.group(1).split(","):
        if "~" in part:
            a, b = part.split("~")
            if a.isdigit() and b.isdigit():
                a, b = int(a), int(b)
                rng = range(a, b + 1) if a <= b else range(a, b - 1, -1)
                out += [img[:m.start()] + str(i) + img[m.end():] for i in rng]
        else:
            out.append(img[:m.start()] + part + img[m.end():])
    return out

def anim_frames(node, south=True):
    """[frame] の image を集める。向きの分岐があれば南向き(手前)を選ぶ。"""
    out = []
    for f in child(node, "frame"):
        out += expand_frames(f.get("image"))
    branches = child(node, "if") + child(node, "else")
    pick = None
    for b in branches:
        d = b.get("direction", "")
        if not d or any(x in d.split(",") for x in ("s", "se", "sw")):
            pick = b
            break
    if pick is not None:
        out += anim_frames(pick)
    seen, res = set(), []
    for f in out:
        if f not in seen:
            seen.add(f); res.append(f)
    return res

def unquote(v):
    if v is None: return None
    v = v.strip()
    tr = v.startswith("_")
    if tr: v = v[1:].strip()
    # "a" + "b" の連結
    parts = re.findall(r'"((?:[^"]|"")*)"', v, re.S)
    s = "".join(parts) if parts else v
    return s.replace('""', '"')

def child(n, tag):
    return n["__children"].get(tag, [])

def load_defines():
    """macros/*.cfg と units.cfg の引数なし #define を集める。"""
    defs = {}
    files = [os.path.join(CORE, "macros", f) for f in os.listdir(os.path.join(CORE, "macros")) if f.endswith(".cfg")]
    files.append(os.path.join(CORE, "units.cfg"))
    for fn in files:
        cur, body = None, []
        for line in open(fn, encoding="utf-8"):
            st = line.strip()
            if st.startswith("#define "):
                parts = st.split()
                cur, body = (parts[1] if len(parts) == 2 else None), []
            elif st.startswith("#enddef"):
                if cur: defs[cur] = "".join(body)
                cur = None
            elif cur is not None:
                body.append(line)
    return defs

DEFINES = None
def expand(text, depth=0):
    """行全体が {NAME} の引数なしマクロを展開する(入れ子 3 段まで)。"""
    if depth > 3: return text
    def rep(m):
        b = DEFINES.get(m.group(1))
        return expand(b, depth + 1) if b is not None else m.group(0)
    return re.sub(r"^\s*\{([A-Z_0-9]+)\}\s*$", rep, text, flags=re.M)

def movetypes():
    tree = parse(expand(open(os.path.join(CORE, "units.cfg"), encoding="utf-8").read()))
    out = {}
    for mt in child(tree, "units")[0]["__children"].get("movetype", []) if child(tree, "units") else []:
        res = {}
        for r in child(mt, "resistance"):
            for k, v in r.items():
                if not k.startswith("__"): res[k] = int(v)
        out[mt["name"]] = {"res": res, "flies": mt.get("flies") == "yes"}
    return out

def main():
    global DEFINES
    DEFINES = load_defines()
    ja = load_po(os.path.join(WES, "po/wesnoth-units/ja.po"))
    mts = movetypes()
    units = {}
    for dp, _, fs in os.walk(os.path.join(CORE, "units")):
        for f in sorted(fs):
            if not f.endswith(".cfg"): continue
            tree = parse(local_defines(open(os.path.join(dp, f), encoding="utf-8").read()))
            for ut in child(tree, "unit_type"):
                uid = ut.get("id")
                if not uid: continue
                name = unquote(ut.get("name"))
                desc = unquote(ut.get("description")) or ""
                atks = []
                for a in child(ut, "attack"):
                    an = unquote(a.get("description")) or a.get("name")
                    specials = [x.strip() for x in (a.get("specials_list") or "").split(",") if x.strip()]
                    for sp in child(a, "specials"):
                        specials += [re.sub(r"^WEAPON_SPECIAL_", "", m).lower() for m in sp["__macros"]]
                    atks.append({"name": a.get("name"), "label": an, "label_ja": ja.get(an, an), "type": a.get("type"),
                                 "range": a.get("range"), "damage": int(a.get("damage", 0)), "number": int(a.get("number", 1)),
                                 "icon": a.get("icon"), "specials": specials})
                abil = [x.strip() for x in (ut.get("abilities_list") or "").split(",") if x.strip()]
                for ab in child(ut, "abilities"):
                    abil += [re.sub(r"^ABILITY_", "", m).lower() for m in ab["__macros"]]
                mt = ut.get("movement_type")
                res = dict(mts.get(mt, {}).get("res", {}))
                for r in child(ut, "resistance"):
                    for k, v in r.items():
                        if not k.startswith("__"): res[k] = int(v)
                anims = {}
                for an in child(ut, "attack_anim"):
                    names = []
                    for fa in child(an, "filter_attack"):
                        names += [x.strip() for x in (fa.get("name") or fa.get("range") or "").split(",") if x.strip()]
                    fr = anim_frames(an)
                    for nme in names or ["*"]:
                        if fr and nme not in anims:
                            anims[nme] = fr
                adv = [a.strip() for a in (ut.get("advances_to") or "null").split(",") if a.strip() and a.strip() != "null"]
                units[uid] = {
                    "id": uid, "file": os.path.relpath(os.path.join(dp, f), CORE), "race": ut.get("race"),
                    "name": name, "name_ja": ja.get(name, name), "desc": desc, "desc_ja": ja.get(desc, ""),
                    "level": int(ut.get("level", 0) or 0), "hp": int(ut.get("hitpoints", 0) or 0),
                    "moves": int(ut.get("movement", 0) or 0), "cost": int(ut.get("cost", 0) or 0),
                    "alignment": ut.get("alignment"), "movetype": mt, "flies": mts.get(mt, {}).get("flies", False),
                    "image": (expand_frames(ut.get("image")) or [None])[0], "anims": anims, "profile": unquote(ut.get("profile")),
                    "advances": adv, "attacks": atks, "abilities": abil, "res": res,
                    "hide_help": ut.get("hide_help") == "yes", "do_not_list": ut.get("do_not_list") == "yes",
                }
    json.dump(units, open(OUT, "w"), ensure_ascii=False, indent=1)
    print(len(units), "units", file=sys.stderr)

main()
