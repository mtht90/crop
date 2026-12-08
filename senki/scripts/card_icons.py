#!/usr/bin/env python3
"""カードの攻撃の行に出す Wesnoth の絵を集める。

- 各カードの近接・遠隔の攻撃に、Wesnoth のその攻撃の絵(attacks/*.png)を対応させて src/attack_icons.json に書く。
- 使う攻撃の絵と、攻撃の属性・時間帯の印(icons/profiles/*.png)を public/assets/ext/w/ へ写す。

使い方: python3 scripts/card_icons.py [/path/to/wesnoth]
"""
import json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
WES = sys.argv[1] if len(sys.argv) > 1 else "/home/user/wesnoth/wesnoth"
tmp = os.path.join(tempfile.mkdtemp(), "wml.json")
subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "wml_units.py"), WES, tmp], check=True)
units = json.load(open(tmp))
cards = json.load(open(os.path.join(ROOT, "src", "cards.json")))["cards"]

out, used = {}, set()
for cid, c in cards.items():
    u = units.get(c.get("wid"))
    if not u:
        continue
    e = {}
    for kind, rng in (("melee", "melee"), ("ranged", "ranged")):
        spec = c.get(kind)
        if not spec:
            continue
        cands = [a for a in u["attacks"] if a["range"] == rng]
        a = next((a for a in cands if a["label_ja"] == spec["name"]), None) or next((a for a in cands if a["type"] == spec["type"]), None) or (cands[0] if cands else None)
        if not a:
            continue
        icon = a.get("icon") or f"attacks/{a['name']}.png"
        icon = icon.strip('"')
        if not os.path.exists(os.path.join(WES, "data/core/images", icon)):
            continue
        e[kind] = os.path.basename(icon)[:-4]
        used.add(icon)
    if e:
        out[cid] = e

dst = os.path.join(ROOT, "public/assets/ext/w/attacks")
os.makedirs(dst, exist_ok=True)
for icon in sorted(used):
    shutil.copy(os.path.join(WES, "data/core/images", icon), os.path.join(dst, os.path.basename(icon)))
prof = os.path.join(ROOT, "public/assets/ext/w/profiles")
os.makedirs(prof, exist_ok=True)
for n in ["blade", "pierce", "impact", "fire", "cold", "arcane", "lawful", "chaotic", "neutral", "liminal", "melee_attack", "ranged_attack"]:
    shutil.copy(os.path.join(WES, "images/icons/profiles", n + ".png"), os.path.join(prof, n + ".png"))
json.dump(out, open(os.path.join(ROOT, "src", "attack_icons.json"), "w"), ensure_ascii=False, separators=(",", ":"))
print(len(out), "cards,", len(used), "attack icons")
