#!/usr/bin/env python3
"""Wesnoth の素材から、このゲーム用のスプライトシート・肖像画・効果音・BGM を作る。

使い方: python3 scripts/import_wesnoth.py /path/to/wesnoth
- ユニット画像: チームカラー(青/赤)に塗り替え → 3倍(最近傍)に拡大 → 白い切り抜き縁を付けて横並びのシートに。
- 肖像画: 最大 420px の webp。
- 音: mp3 に変換(Safari 対応のため)。
素材は Battle for Wesnoth (GPL-2.0-or-later) のもの。CREDITS.md を参照。
"""
import json, os, subprocess, sys
from PIL import Image, ImageFilter, ImageChops

WES = sys.argv[1] if len(sys.argv) > 1 else "/home/user/wesnoth/wesnoth"
IMG = os.path.join(WES, "data/core/images")
SND = os.path.join(WES, "data/core/sounds")
MUS = os.path.join(WES, "data/core/music")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public/assets")
SCALE = 3
OUTLINE = 5

U = "units/"
HL, HM, UD, US, UN, UP = U + "human-loyalists/", U + "human-magi/", U + "undead/", U + "undead-skeletal/", U + "undead-necromancers/", U + "undead-spirit/"
PH, PU = "portraits/humans/", "portraits/undead/"

def seq(prefix, a, b, suffix=".png"):
    return [f"{prefix}{i}{suffix}" for i in range(a, b + 1)]

# id: (立ち絵, 近接フレーム, 遠隔フレーム, 肖像画)
ROSTER = {
    "lieutenant": (HL + "lieutenant.png", seq(HL + "lieutenant-attack-sword-", 1, 3), seq(HL + "lieutenant-crossbow-attack", 1, 2), PH + "lieutenant.webp"),
    "spearman": (HL + "spearman.png", seq(HL + "spearman-attack-se-", 1, 3), [], PH + "spearman.webp"),
    "pikeman": (HL + "pikeman.png", [HL + "pikeman-attack-se.png"], [], PH + "pikeman.webp"),
    "bowman": (HL + "bowman.png", seq(HL + "bowman-melee-attack-", 1, 4), seq(HL + "bowman-bow-attack-", 1, 4), PH + "bowman.webp"),
    "longbowman": (HL + "longbowman.png", seq(HL + "longbowman-melee-attack-", 1, 4), seq(HL + "longbowman-bow-attack-", 1, 4), PH + "longbowman.webp"),
    "cavalryman": (HL + "cavalryman/cavalryman.png", seq(HL + "cavalryman/cavalryman-attack", 1, 6), [], PH + "cavalryman.webp"),
    "dragoon": (HL + "dragoon/dragoon.png", seq(HL + "dragoon/dragoon-melee", 1, 8)[::2], seq(HL + "dragoon/dragoon-xbow-", 1, 4), PH + "cavalier.webp"),
    "heavyinfantry": (HL + "heavyinfantry.png", seq(HL + "heavyinfantry-attack-", 1, 15)[::3], [], PH + "heavy-infantry.webp"),
    "shocktrooper": (HL + "shocktrooper.png", seq(HL + "shocktrooper-attack-", 1, 6), [], PH + "iron-mauler.webp"),
    "mage": (HM + "mage.png", [HM + "mage-attack-staff1.png", HM + "mage-attack-staff2.png"], [HM + "mage-attack-magic1.png", HM + "mage-attack-magic2.png"], PH + "mage.webp"),
    "whitemage": (HM + "white-mage.png", seq(HM + "white-mage-melee-", 1, 6)[::2], seq(HM + "white-mage-magic-", 1, 3), PH + "mage-white.webp"),
    "fencer": (HL + "fencer.png", seq(HL + "fencer-attack-", 1, 9)[::2], [], PH + "fencer.webp"),
    "duelist": (HL + "duelist.png", [HL + "duelist-attack.png"], [HL + "duelist-ranged.png"], PH + "duelist.webp"),
    "horseman": (HL + "horseman/horseman.png", seq(HL + "horseman/horseman-se-attack", 1, 12)[::2] if os.path.exists(os.path.join(IMG, HL + "horseman/horseman-se-attack1.png")) else [], [], PH + "horseman.webp"),
    "knight": (HL + "knight/knight.png", seq(HL + "knight/knight-se-attack", 1, 13)[::2], [], PH + "knight.webp"),
    "lich": (UN + "lich.png", seq(UN + "lich-melee-", 1, 2), seq(UN + "lich-magic-", 1, 3), PU + "lich.webp"),
    "skeleton": (US + "skeleton/skeleton.png", seq(US + "skeleton/skeleton-se-melee", 1, 10)[::2], [], PU + "skeleton.webp"),
    "revenant": (US + "revenant/revenant.png", seq(US + "revenant/revenant-attack-", 1, 10)[::2], [], PU + "revenant.webp"),
    "skelarcher": (US + "archer/archer.png", [US + "archer/archer-attack.png"], seq(US + "archer/archer-bow-attack-", 1, 4), PU + "archer.webp"),
    "boneshooter": (US + "bone-shooter.png", seq(US + "bone-shooter-melee-attack-", 1, 4), seq(US + "bone-shooter-bow-attack-", 1, 4), PU + "bone-shooter.webp"),
    "ghoul": (UD + "ghoul.png", seq(UD + "ghoul-attack-", 1, 4), [], PU + "ghoul.webp"),
    "necrophage": (UD + "necrophage.png", seq(UD + "necrophage-attack-", 1, 4), [], PU + "ghoul.webp"),
    "adept": (UN + "adept.png", [], seq(UN + "adept-magic-", 1, 3), PH + "dark-adept.webp"),
    "darksorcerer": (UN + "dark-sorcerer.png", seq(UN + "dark-sorcerer-attack-staff-", 1, 2), seq(UN + "dark-sorcerer-magic-", 1, 3), PH + "necromancer.webp"),
    "ghost": (UP + "ghost-s-1.png", seq(UP + "ghost-s-attack-", 1, 3), [], PU + "ghost.webp"),
    "wraith": (UP + "wraith-s.png", seq(UP + "wraith-s-attack-", 1, 5), [], PU + "wraith.webp"),
    "chocobone": (US + "chocobone.png", seq(US + "chocobone-attack-", 1, 4), [], PU + "skeletal_rider.webp"),
    "boneknight": (US + "boneknight.png", [US + "boneknight-attack.png", US + "boneknight-attack2.png"], [], PU + "skeletal_rider.webp"),
    "zombie": (UD + "zombie.png", [UD + "zombie-attack.png"], [], PU + "walking-corpse.webp"),
    "soulless": (UD + "soulless.png", [UD + "soulless-attack.png"], [], PU + "soulless.webp"),
}

# Wesnoth の color_range (中間色, 明るい側, 暗い側)
TEAMS = {"blue": ((0x2E, 0x41, 0x9B), (0xFF, 0xFF, 0xFF), (0x0F, 0x0F, 0x0F)),
         "red": ((0xFF, 0x00, 0x00), (0xFF, 0xFF, 0xFF), (0x00, 0x00, 0x00))}
REF_AVG = (0xEC + 0x00 + 0x8C) / 3

def is_magenta(r, g, b):
    return r - g > 40 and g < b and r * 0.28 < b < r * 0.9

def recolor(img, team):
    mid, hi, lo = TEAMS[team]
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0 or not is_magenta(r, g, b):
                continue
            avg = (r + g + b) / 3
            if avg <= REF_AVG:
                t = avg / REF_AVG
                c = [int(t * m + (1 - t) * l) for m, l in zip(mid, lo)]
            else:
                t = (255 - avg) / (255 - REF_AVG)
                c = [int(t * m + (1 - t) * hh) for m, hh in zip(mid, hi)]
            px[x, y] = (c[0], c[1], c[2], a)
    return img

def outline(img):
    """白い切り抜き縁(紙の立ち絵風)と、その外側にうっすら影色の線。"""
    a = img.getchannel("A").point(lambda v: 255 if v > 40 else 0)
    big = a.filter(ImageFilter.MaxFilter(OUTLINE * 2 + 1)).filter(ImageFilter.GaussianBlur(1.2)).point(lambda v: 255 if v > 110 else 0).filter(ImageFilter.GaussianBlur(0.7))
    ring = big.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    base = Image.new("RGBA", img.size, (0, 0, 0, 0))
    base.paste(Image.new("RGBA", img.size, (60, 42, 30, 255)), mask=ring)
    base.paste(Image.new("RGBA", img.size, (250, 246, 236, 255)), mask=big)
    base.alpha_composite(img)
    return base

def load(path):
    p = os.path.join(IMG, path)
    if not os.path.exists(p):
        print("  見つからない:", path)
        return None
    return Image.open(p).convert("RGBA")

def build_unit(uid, spec, manifest):
    stand, melee, ranged, portrait = spec
    groups = {"stand": [stand], "melee": melee, "ranged": ranged}
    frames, index = [], {}
    for g, lst in groups.items():
        index[g] = []
        for f in lst:
            im = load(f)
            if im is None:
                continue
            if uid not in ("ghost", "wraith"):
                # 足元の半透明の影を消す(縁取りに混ざって濁るため)
                px = im.load()
                for y in range(im.height):
                    for x in range(im.width):
                        cr, cg, cb, ca = px[x, y]
                        if ca < 128 or (ca < 255 and cr < 70 and cg < 30 and cb < 100):
                            px[x, y] = (0, 0, 0, 0)
            index[g].append(len(frames))
            frames.append(im)
    if not frames:
        raise SystemExit(f"{uid}: 画像がない")
    # 全フレーム共通の切り抜き範囲(アニメで位置がぶれないように)
    box = None
    for im in frames:
        bb = im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
        if bb:
            box = bb if box is None else (min(box[0], bb[0]), min(box[1], bb[1]), max(box[2], bb[2]), max(box[3], bb[3]))
    pad = 3
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(frames[0].width, box[2] + pad), min(frames[0].height, box[3] + pad))
    fw, fh = (box[2] - box[0]) * SCALE, (box[3] - box[1]) * SCALE
    for team in TEAMS:
        sheet = Image.new("RGBA", (fw * len(frames), fh))
        for i, im in enumerate(frames):
            c = recolor(im.copy(), team).crop(box).resize((fw, fh), Image.NEAREST)
            sheet.alpha_composite(outline(c), (i * fw, 0))
        sheet.save(os.path.join(OUT, "units", f"{uid}_{team}.png"), optimize=True)
    # 足元: 不透明ピクセルの一番下(立ち絵の接地点)
    a = frames[0].crop(box).getchannel("A").point(lambda v: 255 if v > 60 else 0)
    foot = a.getbbox()[3]
    manifest["units"][uid] = {"fw": fw, "fh": fh, "n": len(frames), "frames": index,
                              "foot": round(1 - foot / (box[3] - box[1]), 4)}
    pp = os.path.join(IMG, portrait)
    if os.path.exists(pp):
        im = Image.open(pp).convert("RGBA")
        im.thumbnail((420, 420), Image.LANCZOS)
        im.save(os.path.join(OUT, "portraits", f"{uid}.webp"), quality=84, method=6)
    else:
        print("  肖像画なし:", portrait)

SFX = {
    "spear": "spear.ogg", "sword": "sword-1.ogg", "bow": "bow.ogg", "crossbow": "crossbow.ogg",
    "magic": "magic-missile-1.ogg", "dark": "magic-dark.ogg", "holy": "magic-holy-1.ogg", "mace": "mace.ogg",
    "staff": "staff.ogg", "claws": "claws.ogg", "bite": "bite.ogg", "fist": "fist.ogg",
    "hit_human": "human-hit-2.ogg", "die_human": "human-die-1.ogg", "hit_skel": "skeleton-hit-1.ogg",
    "die_skel": "skeleton-die-1.ogg", "hit_zombie": "zombie-hit-1.ogg", "ghoul": "ghoul-hit.wav",
    "wail": "wail-sml.wav", "die_ghost": "wail-long.wav", "lich_die": "lich-die.ogg", "horse_hit": "horse-hit-1.ogg",
    "canter": "horse-canter.wav", "fanfare": "fanfare-short.wav", "heal": "heal.wav", "poison": "poison.ogg",
    "gold": "gold.ogg", "miss": "miss-1.ogg", "chest": "open-chest.wav",
}
MUSIC = {"title": "main_menu.ogg", "battle1": "loyalists.ogg", "battle2": "battle-epic.ogg",
         "battle3": "underground.ogg", "victory": "victory.ogg", "defeat": "defeat.ogg"}

def ff(src, dst, br):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "2" if br > 96 else "1", "-b:a", f"{br}k", dst], check=True)

def main():
    for d in ("units", "portraits", "sfx", "music", "fx"):
        os.makedirs(os.path.join(OUT, d), exist_ok=True)
    manifest = {"units": {}, "sfx": sorted(SFX), "music": sorted(MUSIC)}
    for uid, spec in ROSTER.items():
        print("unit", uid)
        build_unit(uid, spec, manifest)
    for name, f in {"arrow": "projectiles/missile-ne.png", "darkmissile": "projectiles/darkmissile-ne.png",
                    "whitemissile": "projectiles/whitemissile-ne.png", "bolt": "projectiles/missile-n.png"}.items():
        im = load(f)
        if im:
            im.save(os.path.join(OUT, "fx", name + ".png"))
    for name, f in SFX.items():
        ff(os.path.join(SND, f), os.path.join(OUT, "sfx", name + ".mp3"), 80)
    for name, f in MUSIC.items():
        ff(os.path.join(MUS, f), os.path.join(OUT, "music", name + ".mp3"), 112)
    with open(os.path.join(ROOT, "src", "assets.json"), "w") as fp:
        json.dump(manifest, fp, ensure_ascii=False, indent=1)
    print("done")

main()
