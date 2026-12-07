#!/usr/bin/env python3
"""Wesnoth のユニットから「盤上戦記」のカードを作る。

使い方: python3 scripts/build_cards.py /path/to/wesnoth
- scripts/wml_units.py でユニットの素データを読み、
- 能力値を盤上戦記の小さな数字に直し、移動・攻撃の形と特殊能力を決め、
- src/cards.json(カード定義)と public/assets(立ち絵シート・肖像画・効果音・BGM)を書き出す。
立ち絵は 1 倍のまま(チーム色の塗り替え・拡大・縁取りはブラウザ側で行う)。
素材は Battle for Wesnoth (GPL-2.0-or-later)。CREDITS.md を参照。
"""
import json, math, os, re, subprocess, sys
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
WES = sys.argv[1] if len(sys.argv) > 1 else "/home/user/wesnoth/wesnoth"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(WES, "data/core/images")
SND = os.path.join(WES, "data/core/sounds")
MUS = os.path.join(WES, "data/core/music")
OUT = os.path.join(ROOT, "public/assets")
FAST = "--fast" in sys.argv  # 画像を作り直さない

import importlib.util
spec = importlib.util.spec_from_file_location("wml", os.path.join(os.path.dirname(os.path.abspath(__file__)), "wml_units.py"))

def load_units():
    tmp = os.path.join(ROOT, "scripts", ".units_raw.json")
    subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "wml_units.py"), WES, tmp], check=True)
    u = json.load(open(tmp, encoding="utf-8"))
    os.remove(tmp)
    return u

# ───────── 陣営 ─────────
FACTIONS = {
    "kingdom": "王国軍", "sylvan": "森の民", "horde": "北方連合", "undead": "不死軍団",
    "mountain": "山岳同盟", "dragon": "竜の一族", "dune": "砂の民", "beast": "魔物",
}
DIR_FACTION = {
    "humans": "kingdom", "elves": "sylvan", "merfolk": "sylvan", "wose": "sylvan",
    "orcs": "horde", "trolls": "horde", "goblins": "horde", "nagas": "horde", "ogres": "horde",
    "undead": "undead", "bats": "undead", "dwarves": "mountain", "gryphons": "mountain",
    "drakes": "dragon", "saurians": "dragon", "dunefolk": "dune", "monsters": "beast",
}
EXCLUDE = {"Fire Ant Egg", "Giant Ant Egg", "Tentacle of the Deep", "Fog Clearer"}

def faction_of(u):
    d = u["file"].split("/")[1]
    f = os.path.basename(u["file"])
    if d == "humans" and (f.startswith("Outlaw") or f.startswith("Woodsman")):
        return "mountain"
    return DIR_FACTION.get(d)

# 素データが足りないユニット(マクロで作られているもの)
PATCH = {
    "Walking Corpse": {"hp": 18, "moves": 4, "cost": 8, "movetype": "smallfoot", "image": "units/undead/zombie.png",
                       "anims": {"touch": ["units/undead/zombie-attack.png"]}, "level": 0,
                       "attacks": [{"name": "touch", "label_ja": "接触", "type": "impact", "range": "melee", "damage": 6, "number": 2, "specials": ["plague"]}],
                       "res": {"blade": 100, "pierce": 100, "impact": 100, "fire": 120, "cold": 40, "arcane": 140}, "profile": "portraits/undead/walking-corpse.webp"},
    "Soulless": {"hp": 28, "moves": 4, "cost": 13, "movetype": "smallfoot", "image": "units/undead/soulless.png",
                 "anims": {"touch": ["units/undead/soulless-attack.png"]}, "level": 1,
                 "attacks": [{"name": "touch", "label_ja": "接触", "type": "impact", "range": "melee", "damage": 7, "number": 3, "specials": ["plague"]}],
                 "res": {"blade": 90, "pierce": 70, "impact": 110, "fire": 120, "cold": 40, "arcane": 140}, "profile": "portraits/undead/soulless.webp"},
}

# ───────── 小さな数字への換算 ─────────
def clamp(v, a, b):
    return max(a, min(b, v))

def mini_hp(hp):
    return clamp(round(hp / 7), 2, 16)

def attack_power(a):
    total = a["damage"] * a["number"]
    sp = a["specials"]
    if "magical" in sp: total *= 1.12
    if "marksman" in sp: total *= 1.06
    if "slow" in sp: total *= 0.9
    if "charge" in sp: total *= 0.75  # 2 倍になるので元を下げる
    if "berserk" in sp: total *= 0.8
    return total

def mini_atk(a):
    return clamp(round(attack_power(a) / 8.5), 1, 9)

def mini_res(res):
    out = {}
    for t, v in res.items():
        if t not in ("blade", "pierce", "impact", "fire", "cold", "arcane"):
            continue
        m = -2 if v <= 45 else -1 if v <= 70 else 2 if v >= 150 else 1 if v >= 125 else 0
        if m:
            out[t] = m
    return out

COST_RANGE = {0: (1, 2), 1: (2, 5), 2: (4, 7), 3: (7, 10), 4: (10, 13), 5: (11, 14)}

def mini_cost(u, hp, atk):
    lo, hi = COST_RANGE[min(u["level"], 5)]
    by_wes = round(u["cost"] / 5) if u["cost"] else lo
    by_stat = round((hp * 0.45 + atk * 1.1))
    return clamp(round((by_wes + by_stat) / 2), lo, hi)

RARITY = {0: "C", 1: "C", 2: "R", 3: "E", 4: "L", 5: "L"}
LEGEND_EXTRA = {"Lich", "Necromancer", "Roc", "Kraken", "Sea Serpent", "Wild Wyvern", "Great Troll", "Elvish High Lord", "Grand Knight", "Drake Flameheart", "Mage of Light", "Silver Mage"}

# ───────── 形(dx, dy: dy>0 が前) ─────────
F, B, L, R = (0, 1), (0, -1), (-1, 0), (1, 0)
FL, FR, BL, BR = (-1, 1), (1, 1), (-1, -1), (1, -1)
ORTH, DIAG = [F, B, L, R], [FL, FR, BL, BR]
ALL8 = ORTH + DIAG
FRONT3 = [F, FL, FR]
FRONT5 = [F, FL, FR, L, R]

def st(cells, n=1, jump=False):
    return [{"dx": dx, "dy": dy, "n": n, **({"jump": True} if jump else {})} for dx, dy in cells]

KNIGHT = [{"dx": -1, "dy": 2, "n": 1, "jump": True}, {"dx": 1, "dy": 2, "n": 1, "jump": True}]

GROUP = {
    "smallfoot": "foot", "dunefoot": "foot", "orcishfoot": "foot",
    "armoredfoot": "heavy", "dunearmoredfoot": "heavy",
    "elusivefoot": "agile", "duneelusivefoot": "agile",
    "mounted": "horse", "dunehorse": "horse", "dunearmoredhorse": "horse",
    "woodland": "elf", "dwarvishfoot": "dwarf", "largefoot": "big", "mountainfoot": "big",
    "treefolk": "tree", "undeadfoot": "undead", "gruefoot": "undead",
    "undeadspirit": "spirit", "spirit": "spirit",
    "fly": "fly", "drakefly": "fly", "drakeglide": "fly", "drakeglide2": "fly", "smallfly": "fly",
    "lightfly": "fly", "undeadfly": "fly", "flamefly": "fly",
    "drakefoot": "heavy", "lizard": "lizard", "swimmer": "water", "naga": "water", "deepsea": "water",
    "scuttlefoot": "critter", "rodentfoot": "critter",
}

def movement(group, moves, u, abil):
    """Wesnoth の移動タイプと移動力から、将棋風の動き方を決める。"""
    far = moves >= 7
    if group == "foot":
        if "skirmisher" in abil:
            return st(DIAG, 2) + st([F])
        return st(FRONT5 + ([B] if moves >= 6 else []))
    if group == "heavy":
        return st([F, L, R, B]) + (st([FL, FR]) if moves >= 5 else [])
    if group == "agile":
        return st(DIAG, 2) + st([F, L, R])
    if group == "horse":
        if any("charge" in a["specials"] for a in u["attacks"]) and not any(a["range"] == "ranged" for a in u["attacks"]):
            return st([F], 3) + st([L, R, B])  # 槍騎兵: まっすぐ突っ込む
        return KNIGHT + st([L, R, B]) + (st([F], 2) if moves >= 9 else [])
    if group == "elf":
        if moves >= 8:
            return KNIGHT + st([F, BL, BR]) + st([L, R], 2)
        return st([F, FL, FR, BL, BR]) + (st([L, R]) if moves >= 6 else [])
    if group == "dwarf":
        return st(ALL8)
    if group == "big":
        return st([F, L, R, B]) + (st([FL, FR]) if moves >= 5 else [])
    if group == "tree":
        return st([F, L, R, B])
    if group == "undead":
        return st([F, FL, FR, B]) + (st([L, R]) if moves >= 6 else [])
    if group == "spirit":
        return st(DIAG) + st(ORTH, 2, jump=True)
    if group == "fly":
        return st(ALL8, 2 if moves >= 8 else 1) + (st([F], 2) if moves < 8 else [])
    if group == "lizard":
        return st(DIAG, 2) + st([F, B])
    if group == "water":
        return st([L, R], 2) + st([F, B]) + (st([FL, FR]) if far else [])
    if group == "critter":
        return st([F, FL, FR, B]) + (st([L, R]) if far else [])
    return st(FRONT5)

def melee_cells(group, best, abil, u):
    sp = best["specials"]
    if "charge" in sp and best["type"] == "pierce" and group == "horse":
        return [F, (0, 2)]  # 長柄: 2 マス先まで届く
    if "leadership" in abil:
        return ALL8
    if group in ("spirit", "fly", "dwarf"):
        return FRONT5 + ([B] if group != "dwarf" else [BL, BR])
    if group in ("heavy", "big", "agile", "tree"):
        return FRONT5
    if group == "horse":
        return [F, L, R, B]
    if group == "water":
        return FRONT3 + [L, R]
    return FRONT3

MAG1 = [(0, 1), (0, 2), (-1, 1), (1, 1)]
MAG2 = [(dx, dy) for dy in range(0, 3) for dx in range(-2, 3) if dx or dy]
MAG3 = [(dx, dy) for dy in range(-2, 3) for dx in range(-2, 3) if dx or dy]

SHOT_RANGE = {"bow": 3, "longbow": 3, "crossbow": 3, "slurbow": 3, "thunderstick": 3, "dragonstaff": 3, "javelin": 2, "spear": 2,
              "sling": 2, "knife": 2, "throwing knives": 2, "bolas": 2, "net": 2, "blowgun": 2, "fire breath": 2, "rock": 3}

def ranged_spec(group, best, u):
    sp = best["specials"]
    lvl = u["level"]
    name = (best["name"] or "").lower()
    if "magical" in sp:
        cells = MAG1 if lvl <= 1 else MAG2 if lvl == 2 else MAG3
        return {"kind": "cells", "cells": cells}
    if group == "spirit":
        return {"kind": "cells", "cells": ALL8}  # 叫び声: 周りの 1 体
    if best["type"] == "fire" and (u["race"] == "drake" or "breath" in name):
        return {"kind": "line", "dirs": st([F], 2), "breath": True}
    n = SHOT_RANGE.get(name, 2 if best["type"] in ("impact", "cold") else 3)
    n = min(5, n + max(0, lvl - 1))
    dirs = [F]
    if lvl >= 3 and best["type"] == "pierce" and name in ("bow", "longbow", "crossbow", "slurbow"):
        dirs = [F, FL, FR]  # 熟練の射手は三方へ
    return {"kind": "line", "dirs": st(dirs, n)}

def specials_for(a, u, rng):
    """攻撃の特殊能力(盤上戦記の効果)の一覧。"""
    out = []
    sp = a["specials"]
    for s, k in (("firststrike", "firststrike"), ("charge", "charge"), ("drains", "drain"), ("poison", "poison"),
                 ("slow", "slow"), ("backstab", "backstab"), ("berserk", "berserk"), ("plague", "plague"),
                 ("plague_type", "plague"), ("marksman", "marksman"), ("swarm", "swarm"), ("stun", "knockback"), ("unwieldy", "knockback")):
        if s in sp and k not in out:
            out.append(k)
    if rng == "melee":
        if "magical" in sp and "marksman" not in out:
            out.append("marksman")
        if a["type"] == "impact" and a["damage"] >= 11 and "knockback" not in out:
            out.append("knockback")
        if a["type"] == "blade" and a["damage"] >= 14:
            out.append("cleave")
        if a["type"] == "pierce" and a["damage"] >= 10:
            out.append("pierce")
    else:
        if "magical" in sp and a["type"] == "fire" and u["level"] >= 2:
            out.append("splash")
        if "magical" in sp and a["type"] == "cold" and u["level"] >= 2 and "slow" not in out:
            out.append("slow")
        if a["type"] == "impact" and a["damage"] >= 18:
            out += ["marksman", "knockback"]
    return out

ABIL = {
    "leadership": "leadership", "skirmisher": "skirmish", "steadfast": "steadfast", "cures": "cures",
    "heals_4": "heal1", "heals_8": "heal2", "regenerates_8": "regen2", "regenerates_4": "regen1",
    "ambush": "conceal", "concealment": "conceal", "nightstalk": "conceal", "submerge": "conceal", "swamp_lurk": "conceal",
    "burrow": "conceal", "feeding": "feed", "illumination": "guard", "teleport": "teleport",
}

def abilities_for(u, group):
    out = []
    for a in u["abilities"]:
        k = ABIL.get(a)
        if k and k not in out:
            out.append(k)
    if "heal2" in out and "heal1" in out: out.remove("heal1")
    if "regen2" in out and "regen1" in out: out.remove("regen1")
    if group in ("fly", "spirit") and "skirmish" not in out:
        out.append("fly")
    if any("guard" in a["specials"] for a in u["attacks"]) and "guard" not in out:
        out.append("guard")
    # 夜目の効く者だけでなく、水中・森に潜む者も隠密扱い。射撃の的にならないのは強すぎるので重い駒には付けない
    if "conceal" in out and u["level"] >= 3 and group in ("undead",):
        out.remove("conceal")
    return out

def role_title(group, abil, u, has_ranged, ranged_magic):
    if "leadership" in abil: return "指揮官"
    if "heal2" in abil or "heal1" in abil: return "癒し手"
    if ranged_magic: return "術士"
    if group == "spirit": return "霊体"
    if group == "fly": return "飛兵"
    if group == "horse": return "騎兵"
    if group == "heavy": return "重装兵"
    if group == "agile": return "軽業師"
    if group == "big": return "巨躯"
    if group == "water": return "水の民"
    if group in ("critter",) or faction_of(u) == "beast": return "魔獣"
    if has_ranged and not u["attacks"][0]["range"] == "melee": return "射手"
    if has_ranged: return "兵士"
    return "戦士"

# ───────── 効果音 ─────────
SFX_FILES = {
    "sword": "sword-1.ogg", "axe": "axe.ogg", "dagger": "dagger-swish.wav", "spear": "spear.ogg", "mace": "mace.ogg",
    "club": "club.ogg", "staff": "staff.ogg", "flail": "flail.ogg", "claws": "claws.ogg", "bite": "bite.ogg",
    "fist": "fist.ogg", "pincers": "pincers.ogg", "tail": "tail.ogg", "melee_fire": "melee-fire.ogg", "touch": "magic-dark.ogg",
    "bow": "bow.ogg", "crossbow": "crossbow.ogg", "throw": "throw-2.wav", "sling": "sling.ogg", "knife": "throwing-knife.ogg",
    "gun": "thunderstick.ogg", "dragonstick": "dragonstick.ogg", "net": "net.wav", "magic": "magic-missile-1.ogg",
    "dark": "magic-dark.ogg", "dark_big": "magic-dark-big.ogg", "holy": "magic-holy-1.ogg", "faerie": "magic-faeriefire.ogg",
    "thorns": "magic-thorns-1.ogg", "lightning": "lightning.ogg", "flame": "flame-big.ogg", "fire": "fire.wav",
    "wail": "wail-sml.wav", "water": "water-blast.wav", "ink": "ink.ogg", "mud": "mud-glob.ogg", "entangle": "entangle.wav",
    "hit_human": "human-hit-2.ogg", "die_human": "human-die-1.ogg", "hit_female": "human-female-hit-1.ogg", "die_female": "human-female-die-1.ogg",
    "hit_old": "human-old-hit-1.ogg", "die_old": "human-old-die-1.ogg",
    "hit_elf": "elf-hit-1.ogg", "hit_dwarf": "dwarf-hit-2.ogg", "die_dwarf": "dwarf-die-1.ogg", "hit_orc": "orc-hit-1.ogg", "die_orc": "orc-die-1.ogg",
    "hit_goblin": "goblin-hit-1.ogg", "die_goblin": "goblin-die-1.ogg", "hit_troll": "troll-hit-1.ogg", "die_troll": "troll-die-1.ogg",
    "hit_ogre": "ogre-hit-1.ogg", "die_ogre": "ogre-die-1.ogg", "hit_skel": "skeleton-hit-1.ogg", "die_skel": "skeleton-die-1.ogg",
    "hit_bigskel": "skeleton-big-hit-1.ogg", "die_bigskel": "skeleton-big-die.ogg", "hit_zombie": "zombie-hit-1.ogg", "die_zombie": "groan.wav",
    "ghoul": "ghoul-hit.wav", "die_ghost": "wail-long.wav", "hit_lich": "lich-hit-1.ogg", "lich_die": "lich-die.ogg",
    "hit_bat": "bat-hit-1.ogg", "hit_drake": "drake-hit-1.ogg", "die_drake": "drake-die.ogg", "hit_hiss": "hiss-hit.wav", "die_hiss": "hiss-die.wav",
    "hit_naga": "naga-hit-1.ogg", "die_naga": "naga-die.ogg", "hit_mer": "mermen-hit.wav", "die_mer": "mermen-die.ogg",
    "hit_mermaid": "mermaid-hit.ogg", "die_mermaid": "mermaid-die.ogg", "hit_wose": "wose-hit.ogg", "die_wose": "wose-die.ogg",
    "hit_gryphon": "gryphon-hit-1.ogg", "die_gryphon": "gryphon-die-1.ogg", "hit_wolf": "wolf-hit-1.ogg", "die_wolf": "wolf-die-1.ogg",
    "horse_hit": "horse-hit-1.ogg", "die_horse": "horse-die.ogg", "hit_yeti": "yeti-hit.ogg", "die_yeti": "yeti-die.ogg",
    "hit_squishy": "squishy-hit.wav", "hit_tusker": "tusker-hit.wav" if False else "squishy-hit.wav", "growl": "wolf-growl-1.ogg",
    # 演出用
    "canter": "horse-canter.wav", "fanfare": "fanfare-short.wav", "heal": "heal.wav", "poison": "poison.ogg", "gold": "gold.ogg",
    "miss": "miss-1.ogg", "chest": "open-chest.wav", "slowed": "slowed.wav", "explosion": "explosion.ogg", "rumble": "rumble.ogg",
    "potion": "potion.ogg", "petrified": "petrified.ogg", "gryphon_shriek": "gryphon-shriek-1.ogg",
}

def melee_sfx(a):
    n = (a["name"] or "").lower()
    for keys, s in ((("claws", "talons"), "claws"), (("fangs", "bite", "jaw", "beak", "teeth"), "bite"), (("pincers", "sting", "mandibles"), "pincers"),
                    (("fist", "punch", "hooves", "kick", "ram"), "fist"), (("tail",), "tail"), (("staff", "scepter", "baton"), "staff"),
                    (("mace", "hammer", "morning star", "war hammer", "war talon"), "mace"), (("club", "crush", "cudgel"), "club"),
                    (("flail",), "flail"), (("axe", "battle axe", "berserker frenzy", "cleaver"), "axe"), (("dagger", "knife", "short sword"), "dagger"),
                    (("spear", "pike", "lance", "trident", "halberd", "javelin"), "spear"), (("touch",), "touch")):
        if any(k in n for k in keys):
            return s
    if a["type"] == "fire": return "melee_fire"
    if a["type"] == "impact": return "club"
    if a["type"] == "pierce": return "spear"
    if a["type"] in ("arcane", "cold"): return "touch"
    return "sword"

def ranged_sfx(a):
    n = (a["name"] or "").lower()
    sp = a["specials"]
    if "crossbow" in n or "slurbow" in n: return "crossbow"
    if "bow" in n: return "bow"
    if "thunder" in n: return "gun"
    if "dragonstaff" in n: return "dragonstick"
    if "sling" in n: return "sling"
    if "knife" in n or "knives" in n or "dagger" in n: return "knife"
    if "net" in n or "bolas" in n: return "net"
    if "javelin" in n or "spear" in n or "rock" in n or "boulder" in n: return "throw"
    if "breath" in n: return "flame"
    if "ink" in n: return "ink"
    if "mud" in n: return "mud"
    if "entangle" in n or "ensnare" in n: return "entangle"
    if "wail" in n or "scream" in n: return "wail"
    if "lightning" in n: return "lightning"
    if "thorns" in n: return "thorns"
    if "faerie" in n: return "faerie"
    if "water" in n: return "water"
    if a["type"] == "fire": return "magic" if "magical" in sp else "fire"
    if a["type"] == "arcane": return "holy"
    if a["type"] == "cold": return "dark_big" if a["damage"] >= 12 else "dark"
    return "throw"

def body_sfx(u):
    r = u["race"] or ""
    i = u["id"]
    fem = any(k in i for k in ("Mermaid", "Shaman", "Druid", "Sorceress", "Enchantress", "Lady", "Shyde", "Sylph", "Saurian Skirmisher", "Ambusher", "Flanker", "Spearthrower", "Saurian Javelineer", "Harrier", "Strider"))
    table = {
        "human": ("hit_human", "die_human"), "dunefolk": ("hit_human", "die_human"), "elf": ("hit_elf", "die_human"),
        "dwarf": ("hit_dwarf", "die_dwarf"), "orc": ("hit_orc", "die_orc"), "goblin": ("hit_goblin", "die_goblin"),
        "troll": ("hit_troll", "die_troll"), "ogre": ("hit_ogre", "die_ogre"), "drake": ("hit_drake", "die_drake"),
        "lizard": ("hit_hiss", "die_hiss"), "naga": ("hit_naga", "die_naga"), "merman": ("hit_mer", "die_mer"),
        "wose": ("hit_wose", "die_wose"), "gryphon": ("hit_gryphon", "die_gryphon"), "wolf": ("hit_wolf", "die_wolf"),
        "horse": ("horse_hit", "die_horse"), "bats": ("hit_bat", "die_ghost"), "undead": ("hit_skel", "die_skel"),
    }
    hit, die = table.get(r, ("hit_squishy", "die_zombie"))
    if r == "undead":
        if "Ghost" in i or u["movetype"] == "undeadspirit":
            hit, die = "wail", "die_ghost"
        elif u["movetype"] == "gruefoot":
            hit, die = "ghoul", "die_zombie"
        elif "Lich" in i:
            hit, die = "hit_lich", "lich_die"
        elif i in ("Walking Corpse", "Soulless"):
            hit, die = "hit_zombie", "die_zombie"
        elif i in ("Dark Adept", "Dark Sorcerer", "Necromancer"):
            hit, die = "hit_human", "die_human"
        elif u["level"] >= 2 and "Shooter" not in i:
            hit, die = "hit_bigskel", "die_bigskel"
    if r == "merman" and "Mermaid" in i:
        hit, die = "hit_mermaid", "die_mermaid"
    if r in ("human", "dunefolk", "elf") and fem:
        hit, die = ("hit_female" if r != "elf" else "hit_elf"), "die_female"
    if "Mage" in i and u["level"] >= 4 or i == "Elder Mage":
        hit, die = "hit_old", "die_old"
    if i == "Yeti":
        hit, die = "hit_yeti", "die_yeti"
    if i in ("Wolf", "Great Wolf", "Direwolf", "Goblin Knight", "Wolf Rider", "Direwolf Rider", "Goblin Pillager") and r != "goblin":
        hit, die = "hit_wolf", "die_wolf"
    return hit, die

# ───────── 画像 ─────────
def img(path):
    if not path: return None
    p = os.path.join(IMG, path)
    if not os.path.exists(p): return None
    try:
        return Image.open(p).convert("RGBA")
    except Exception:
        return None

def strip_shadow(im, spirit):
    if spirit: return im
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a < 128 or (a < 255 and r < 70 and g < 30 and b < 100):
                px[x, y] = (0, 0, 0, 0)
    return im

def pick(frames, k):
    if len(frames) <= k: return frames
    step = (len(frames) - 1) / (k - 1)
    return [frames[round(i * step)] for i in range(k)]

def anim_for(u, attack):
    if not attack: return []
    an = u["anims"]
    fr = an.get(attack["name"]) or an.get(attack["range"]) or []
    fr = [f for f in fr if f.startswith("units/") and os.path.exists(os.path.join(IMG, f))]
    return pick(fr, 5)

def build_sheet(cid, u, melee, ranged, spirit):
    groups = {"stand": [u["image"]], "melee": anim_for(u, melee), "ranged": anim_for(u, ranged)}
    frames, index = [], {}
    for g, lst in groups.items():
        index[g] = []
        for f in lst:
            im = img(f)
            if im is None: continue
            if frames and im.size != frames[0].size:
                c = Image.new("RGBA", frames[0].size)
                c.alpha_composite(im, ((frames[0].width - im.width) // 2, (frames[0].height - im.height) // 2))
                im = c
            index[g].append(len(frames))
            frames.append(strip_shadow(im, spirit))
    if not frames:
        return None
    box = None
    for im in frames:
        bb = im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
        if bb:
            box = bb if box is None else (min(box[0], bb[0]), min(box[1], bb[1]), max(box[2], bb[2]), max(box[3], bb[3]))
    if box is None:
        return None
    pad = 3
    W, H = frames[0].size
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(W, box[2] + pad), min(H, box[3] + pad))
    fw, fh = box[2] - box[0], box[3] - box[1]
    sheet = Image.new("RGBA", (fw * len(frames), fh))
    for i, im in enumerate(frames):
        sheet.alpha_composite(im.crop(box), (i * fw, 0))
    if not FAST:
        sheet.save(os.path.join(OUT, "units", f"{cid}.png"), optimize=True)
    a = frames[0].crop(box).getchannel("A").point(lambda v: 255 if v > 60 else 0)
    foot = (a.getbbox() or (0, 0, 0, fh))[3]
    return {"fw": fw, "fh": fh, "n": len(frames), "frames": index, "foot": round(1 - foot / fh, 4)}

FACTION_BG = {"kingdom": ((44, 74, 150), (16, 22, 48)), "sylvan": ((52, 120, 70), (14, 34, 22)), "horde": ((150, 70, 40), (40, 16, 10)),
              "undead": ((90, 60, 130), (20, 12, 34)), "mountain": ((130, 100, 70), (34, 24, 16)), "dragon": ((170, 60, 50), (42, 12, 10)),
              "dune": ((190, 140, 70), (60, 36, 14)), "beast": ((80, 110, 100), (16, 28, 26))}

def card_art(cid, u, faction):
    """肖像画のないユニット用: 立ち絵を大きく描いたカード絵。"""
    im = img(u["image"])
    if im is None: return False
    im = strip_shadow(im, False)
    bb = im.getchannel("A").getbbox()
    if not bb: return False
    im = im.crop(bb)
    W, H = 320, 380
    hi, lo = FACTION_BG[faction]
    bg = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(bg)
    for r in range(max(W, H), 0, -4):
        t = r / max(W, H)
        c = tuple(int(lo[i] * t + hi[i] * (1 - t)) for i in range(3))
        d.ellipse((W / 2 - r, H * 0.45 - r, W / 2 + r, H * 0.45 + r), fill=c + (255,))
    # 光の筋
    rays = Image.new("RGBA", (W, H))
    rd = ImageDraw.Draw(rays)
    for k in range(14):
        ang = k / 14 * math.tau
        rd.polygon([(W / 2, H * 0.45), (W / 2 + math.cos(ang) * 600, H * 0.45 + math.sin(ang) * 600),
                    (W / 2 + math.cos(ang + 0.12) * 600, H * 0.45 + math.sin(ang + 0.12) * 600)], fill=(255, 240, 200, 18))
    bg.alpha_composite(rays)
    s = min((W * 0.86) / im.width, (H * 0.8) / im.height)
    s = max(1, math.floor(s))
    big = im.resize((im.width * s, im.height * s), Image.NEAREST)
    sh = Image.new("RGBA", (W, H))
    ImageDraw.Draw(sh).ellipse((W / 2 - big.width * 0.35, H * 0.86 - 14, W / 2 + big.width * 0.35, H * 0.86 + 14), fill=(0, 0, 0, 110))
    bg.alpha_composite(sh.filter(ImageFilter.GaussianBlur(6)))
    x, y = (W - big.width) // 2, int(H * 0.88) - big.height
    glow = Image.new("RGBA", (W, H))
    glow.paste((255, 255, 255, 140), (x, y), big.getchannel("A"))
    bg.alpha_composite(glow.filter(ImageFilter.GaussianBlur(5)))
    bg.alpha_composite(big, (x, max(0, y)))
    bg.convert("RGB").save(os.path.join(OUT, "portraits", f"{cid}.webp"), quality=82, method=6)
    return True

def portrait(cid, u, faction):
    if FAST: return True
    p = (u.get("profile") or "").split("~")[0]
    pp = os.path.join(IMG, p) if p else None
    if pp and os.path.exists(pp):
        im = Image.open(pp).convert("RGBA")
        im.thumbnail((360, 360), Image.LANCZOS)
        im.save(os.path.join(OUT, "portraits", f"{cid}.webp"), quality=80, method=6)
        return True
    return card_art(cid, u, faction)

# ───────── 本体 ─────────
def slug(uid):
    return re.sub(r"[^a-z0-9]+", "_", uid.lower()).strip("_")

def flavor(desc):
    d = re.sub(r"\s+", "", desc or "")
    if not d: return ""
    parts = re.split(r"(?<=。)", d)
    out = ""
    for p in parts:
        if len(out) + len(p) > 70 and out: break
        out += p
    return out

def main():
    for d in ("units", "portraits", "sfx", "music", "fx", "items"):
        os.makedirs(os.path.join(OUT, d), exist_ok=True)
    raw = load_units()
    for k, v in PATCH.items():
        raw[k].update(v)
    ids = {k: slug(k) for k in raw}
    cards, used_sfx = {}, set()
    for uid, u in sorted(raw.items(), key=lambda kv: (kv[1]["level"], kv[0])):
        fac = faction_of(u)
        if not fac or uid in EXCLUDE or u["hp"] <= 0 or not u["image"]:
            continue
        group = GROUP.get(u["movetype"], "foot")
        abil = abilities_for(u, group)
        melees = [a for a in u["attacks"] if a["range"] == "melee"]
        rangeds = [a for a in u["attacks"] if a["range"] == "ranged"]
        bm = max(melees, key=attack_power) if melees else None
        br = max(rangeds, key=attack_power) if rangeds else None
        hp = mini_hp(u["hp"])
        m_atk = mini_atk(bm) if bm else 0
        r_atk = mini_atk(br) if br else 0
        cid = ids[uid]
        spirit = group == "spirit" or "Ghost" in uid or "Wraith" in uid or "Spectre" in uid
        sheet = build_sheet(cid, u, bm, br, spirit)
        if sheet is None:
            print("  画像なし:", uid)
            continue
        has_portrait = portrait(cid, u, fac)
        hit, die = body_sfx(u)
        sfx = {"hit": hit, "die": die}
        if bm: sfx["melee"] = melee_sfx(bm)
        if br: sfx["ranged"] = ranged_sfx(br)
        used_sfx.update(sfx.values())
        card = {
            "id": cid, "wid": uid, "name": u["name_ja"], "en": uid, "faction": fac, "level": u["level"],
            "align": u["alignment"] or "neutral",
            "rarity": "L" if (u["level"] >= 4 or uid in LEGEND_EXTRA) else RARITY[u["level"]],
            "hp": hp, "move": movement(group, u["moves"], u, abil), "abilities": abil,
            "title": role_title(group, abil, u, bool(br), bool(br and "magical" in br["specials"])),
            "flavor": flavor(u["desc_ja"]), "desc": re.sub(r"[ \t]+", "", (u["desc_ja"] or "").strip()),
            "res": mini_res(u["res"]), "sfx": sfx, "sprite": sheet, "group": group,
            "promo": [ids[a] for a in u["advances"] if a in raw and a not in EXCLUDE],
        }
        if bm:
            card["melee"] = {"dmg": m_atk, "type": bm["type"], "name": bm["label_ja"], "cells": melee_cells(group, bm, abil, u),
                             "sp": specials_for(bm, u, "melee")}
        if br:
            rs = ranged_spec(group, br, u)
            card["ranged"] = {"dmg": r_atk, "type": br["type"], "name": br["label_ja"], **rs,
                              "magic": "magical" in br["specials"], "sp": specials_for(br, u, "ranged")}
        card["cost"] = mini_cost(u, hp, max(m_atk, r_atk))
        cards[cid] = card
    # 昇格先と元
    for c in cards.values():
        c["promo"] = [p for p in c["promo"] if p in cards]
    for c in cards.values():
        for p in c["promo"]:
            cards[p].setdefault("from", []).append(c["id"])
    # 倒されて持ち駒になるときの姿: 系統の一番下(レベル 1 があればそれ)
    def root(cid, seen=()):
        c = cards[cid]
        fr = [f for f in c.get("from", []) if f not in seen]
        if not fr: return cid
        r = root(fr[0], seen + (cid,))
        if cards[r]["level"] == 0 and c["level"] >= 1:
            return cid  # レベル 0(農民など)までは戻さない
        return r
    for c in cards.values():
        c["base"] = root(c["id"])
    if not FAST:
        for name, f in SFX_FILES.items():
            if name in used_sfx or not name.startswith(("hit_", "die_")) or True:
                src = os.path.join(SND, f)
                if os.path.exists(src):
                    dst = os.path.join(OUT, "sfx", name + ".mp3")
                    if not os.path.exists(dst):
                        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "1", "-b:a", "72k", dst], check=True)
        for name, f in {"title": "main_menu.ogg", "battle1": "loyalists.ogg", "battle2": "battle-epic.ogg", "battle3": "underground.ogg",
                        "victory": "victory.ogg", "defeat": "defeat.ogg"}.items():
            dst = os.path.join(OUT, "music", name + ".mp3")
            if not os.path.exists(dst):
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", os.path.join(MUS, f), "-b:a", "112k", dst], check=True)
        for name, f in {"arrow": "projectiles/missile-ne.png", "darkmissile": "projectiles/darkmissile-ne.png",
                        "whitemissile": "projectiles/whitemissile-ne.png", "bolt": "projectiles/missile-n.png"}.items():
            im = img(f)
            if im: im.save(os.path.join(OUT, "fx", name + ".png"))
        for name, f in {"chest_closed": "items/chest-plain-closed.png", "chest_open": "items/chest-plain-open.png",
                        "gold_chest_closed": "items/chest-gold-closed.png" if os.path.exists(os.path.join(IMG, "items/chest-gold-closed.png")) else "items/chest-plain-closed.png",
                        "gold_chest_open": "items/chest-gold-open.png" if os.path.exists(os.path.join(IMG, "items/chest-gold-open.png")) else "items/chest-plain-open.png",
                        "gold_pile": "items/gold-coins-large.png"}.items():
            im = img(f)
            if im:
                bb = im.getchannel("A").getbbox()
                im = im.crop(bb)
                im = im.resize((im.width * 3, im.height * 3), Image.NEAREST)
                im.save(os.path.join(OUT, "items", name + ".png"), optimize=True)
    available = sorted(n for n in SFX_FILES if os.path.exists(os.path.join(OUT, "sfx", n + ".mp3")))
    data = {"factions": FACTIONS, "sfx": available, "music": ["battle1", "battle2", "battle3", "defeat", "title", "victory"], "cards": cards}
    with open(os.path.join(ROOT, "src", "cards.json"), "w", encoding="utf-8") as fp:
        json.dump(data, fp, ensure_ascii=False, separators=(",", ":"))
    from collections import Counter
    print(len(cards), "cards", Counter(c["faction"] for c in cards.values()), Counter(c["rarity"] for c in cards.values()))

main()
