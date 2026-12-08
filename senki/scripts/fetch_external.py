#!/usr/bin/env python3
"""盤・小物・UI・演出・効果音の外部素材を集めて public/assets に置く。

出どころ(すべて CREDITS.md に記載):
  - Poly Haven(CC0): 3D モデル・PBR テクスチャ・HDRI     https://polyhaven.com
  - Kenney(CC0, OpenGameArt 経由): パーティクル・UI 部品・アイコン・効果音
  - Battle for Wesnoth(GPL v2+): 地形・風景・アイテム・光輪・投射物・物語の絵・効果音

使い方: python3 scripts/fetch_external.py [/path/to/wesnoth] [kenney の展開先]
  Kenney の zip は OpenGameArt から取得して展開する(なければ自動でダウンロード)。
"""
import io, json, os, shutil, subprocess, sys, urllib.request, zipfile

from PIL import Image, ImageOps

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "public", "assets")
WES = sys.argv[1] if len(sys.argv) > 1 else "/home/user/wesnoth/wesnoth"
KEN = sys.argv[2] if len(sys.argv) > 2 else "/tmp/kenney"
UA = {"User-Agent": "senki-asset-fetch"}


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def save_img(im: Image.Image, path: str, q=84):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    ext = path.rsplit(".", 1)[1]
    if ext == "jpg":
        im.convert("RGB").save(path, "JPEG", quality=q, optimize=True, progressive=True)
    elif ext == "webp":
        im.save(path, "WEBP", quality=q, method=6)
    else:
        im.save(path, "PNG", optimize=True)


def fit(im: Image.Image, mx: int) -> Image.Image:
    if max(im.size) <= mx:
        return im
    k = mx / max(im.size)
    return im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)


# ───────── Poly Haven ─────────
PH_MODELS = {
    # 名前: (テクスチャの最大辺, 面の数を減らす割合)
    "treasure_chest": (1024, 0.25),
    "wooden_candlestick": (512, 0.08),
    "book_encyclopedia_set_01": (512, 0.15),
    "seadogs_compass": (512, 0.5),
    "brass_goblets": (512, 0.5),
    "kite_shield": (512, 0.5),
    "modular_fort_01": (1024, 0.5),
    "shrub_02": (512, 0.3),
    "magnifying_glass_01": (512, 0.5),
    "ornate_medieval_dagger": (512, 0.5),
    "Lantern_01": (512, 0.4),
    # 戦場の木・岩・小物
    "tree_small_02": (512, 0.02, True),  # 葉が多いので強く減らしてまとめる
    "boulder_01": (512, 0.3),
    "rock_moss_set_01": (512, 0.3),
    "tree_stump_01": (512, 0.3),
    "wooden_barrels_01": (512, 0.3),
    "fern_02": (512, 0.3),
    "dead_tree_trunk": (512, 0.3),
    # 地形: 草むら(身を隠せる)・木箱(壁)
    "grass_medium_01": (512, 0.04, True),
    "shrub_04": (512, 0.06, True),
    # 地形: 森の木、岩山、丘の石、野の草花、村のたき火
    "tree_small_02__lod": (512, 0.004, True, 0.05),
    "namaqualand_cliff_01": (1024, 0.015, True),
    "namaqualand_boulder_02": (512, 0.015, True),
    "rock_07": (512, 0.05, True),
    "stone_01": (512, 0.015, True),
    "dandelion_01": (512, 0.012, True),
    "stone_fire_pit": (512, 1.0),
}
# glTF を meshopt 圧縮の .glb にまとめる道具(npm の @gltf-transform/cli)
GLTF_TRANSFORM = os.environ.get("GLTF_TRANSFORM", "gltf-transform")
PH_TEX = ["dark_wood", "brown_leather", "fabric_leather_02", "leafy_grass", "brown_mud_dry", "cobblestone_floor_01",
          # 地形の地面: 草地・道・森の土・丘・岩山・川底・村の石畳・水面のさざ波(砂の波紋)
          "rocky_terrain_02", "dry_ground_rocks", "brown_mud_leaves_01", "aerial_grass_rock", "aerial_rocks_02", "river_small_rocks", "grassy_cobblestone", "coast_sand_01"]
# 地形の地面は色の絵だけ(草地は凹凸も、水面のさざ波は砂の波紋の凹凸だけ)
PH_TEX_KINDS = {"rocky_terrain_02": "diff nor", "dry_ground_rocks": "diff", "brown_mud_leaves_01": "diff", "aerial_grass_rock": "diff",
                "aerial_rocks_02": "diff", "river_small_rocks": "diff", "grassy_cobblestone": "diff", "coast_sand_01": "nor"}
# カードなど UI に貼る素材(色の絵だけ、512px)
PH_MAT = ["floral_jacquard"]
PH_HDRI = "reading_room"


def polyhaven():
    for m, (mx, ratio, *heavy) in PH_MODELS.items():
        glb = os.path.join(OUT, "world", "models", m + ".glb")
        if os.path.exists(glb):
            continue
        # 名前の "__" より後は同じモデルの別の軽さ(例: tree_small_02__lod は森にたくさん並べる用)
        src = m.split("__")[0]
        dst = os.path.join(KEN, "ph", m)
        info = json.loads(get(f"https://api.polyhaven.com/files/{src}"))["gltf"]["1k"]["gltf"]
        gltf = json.loads(get(info["url"]))
        os.makedirs(dst, exist_ok=True)
        rename = {}
        for rel, f in info["include"].items():
            data = get(f["url"])
            if rel.endswith((".jpg", ".png")):
                im = fit(Image.open(io.BytesIO(data)), mx)
                new = os.path.splitext(rel)[0] + ".jpg"
                save_img(im, os.path.join(dst, new), 82)
                rename[rel] = new
            else:
                p = os.path.join(dst, rel)
                os.makedirs(os.path.dirname(p), exist_ok=True)
                open(p, "wb").write(data)
        for img in gltf.get("images", []):
            if img.get("uri") in rename:
                img["uri"] = rename[img["uri"]]
                img["mimeType"] = "image/jpeg"
        json.dump(gltf, open(os.path.join(dst, m + ".gltf"), "w"), separators=(",", ":"))
        subprocess.run([GLTF_TRANSFORM, "optimize", os.path.join(dst, m + ".gltf"), mk(glb), "--compress", "meshopt",
                        "--simplify-ratio", str(ratio), "--simplify-error", str(heavy[1]) if len(heavy) > 1 else "0.01" if heavy else "0.002", "--texture-compress", "false",
                        "--join", "true" if heavy else "false", "--flatten", "true" if heavy else "false", "--instance", "false"], check=True, capture_output=True)
        print("model", m)
    for t in PH_TEX:
        files = json.loads(get(f"https://api.polyhaven.com/files/{t}"))
        for kind, key in (("diff", "Diffuse"), ("nor", "nor_gl"), ("arm", "arm")):
            if kind not in PH_TEX_KINDS.get(t, "diff nor arm").split():
                continue
            p = os.path.join(OUT, "world", "tex", f"{t}_{kind}.jpg")
            if os.path.exists(p):
                continue
            im = Image.open(io.BytesIO(get(files[key]["1k"]["jpg"]["url"])))
            save_img(im, p, 84)
        print("texture", t)
    for t in PH_MAT:
        p = os.path.join(OUT, "ext", "mat", t + ".jpg")
        if os.path.exists(p):
            continue
        files = json.loads(get(f"https://api.polyhaven.com/files/{t}"))
        save_img(fit(Image.open(io.BytesIO(get((files.get("Diffuse") or files.get("Color") or files.get("diff"))["1k"]["jpg"]["url"]))), 512), mk(p), 85)
        print("material", t)
    p = os.path.join(OUT, "world", "hdri", PH_HDRI + ".hdr")
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        files = json.loads(get(f"https://api.polyhaven.com/files/{PH_HDRI}"))
        open(p, "wb").write(get(files["hdri"]["1k"]["hdr"]["url"]))
        print("hdri", PH_HDRI)


# ───────── Kenney ─────────
KENNEY_ZIPS = ["kenney_particlePack.zip", "UIpack_RPG.zip", "kenney_fantasy-ui-borders.zip", "Kenney_gameIcons.zip", "kenney_interfaceSounds.zip", "RPGsounds_Kenney.zip"]
PARTICLES = [
    "circle_01", "circle_02", "circle_03", "circle_04", "circle_05", "light_01", "light_03", "magic_01", "magic_02", "magic_03", "magic_04", "magic_05",
    "star_04", "star_05", "star_06", "star_07", "star_08", "star_09", "flare_01", "spark_05", "spark_06", "trace_06", "trace_07",
    "flame_05", "fire_01", "smoke_04", "smoke_07", "slash_02", "slash_03", "symbol_01", "symbol_02", "twirl_02", "scorch_02", "dirt_02",
]
UI_PARTS = [
    "buttonLong_beige", "buttonLong_beige_pressed", "buttonLong_brown", "buttonLong_brown_pressed", "buttonLong_grey", "buttonLong_blue",
    "buttonSquare_beige", "buttonSquare_brown", "buttonRound_beige", "buttonRound_brown", "panel_beige", "panel_beigeLight", "panel_brown",
    "panelInset_beige", "panelInset_beigeLight", "panelInset_brown",
    "barBack_horizontalLeft", "barBack_horizontalMid", "barBack_horizontalRight",
    "barYellow_horizontalLeft", "barYellow_horizontalMid", "barYellow_horizontalRight",
    "barGreen_horizontalLeft", "barGreen_horizontalMid", "barGreen_horizontalRight",
    "barRed_horizontalLeft", "barRed_horizontalMid", "barRed_horizontalRight",
    "barBlue_horizontalBlue", "barBlue_horizontalLeft", "barBlue_horizontalRight",
    "arrowBeige_left", "arrowBeige_right", "arrowBrown_left", "arrowBrown_right", "iconCheck_beige", "iconCross_beige", "iconCross_brown", "cursorSword_gold",
]
ICONS = ["home", "gear", "musicOn", "musicOff", "audioOn", "audioOff", "menuList", "cross", "question", "return", "information", "star", "locked",
         "trophy", "previous", "next", "right", "left", "checkmark", "plus", "trashcan", "exitLeft", "target", "medal1", "zoom", "shoppingBasket", "singleplayer", "multiplayer", "menuGrid", "warning", "rewind"]
# 枠: 金・銀・銅・虹(淡い桃)・焦げ茶に染める
BORDER_TINTS = {"gold": (236, 196, 104), "silver": (214, 226, 242), "bronze": (196, 138, 84), "rose": (255, 165, 226), "dark": (74, 46, 26), "cream": (246, 232, 200)}
BORDERS = ["panel-border-007", "panel-border-011", "panel-border-014", "panel-border-019", "panel-border-029"]
SOUNDS = {
    # 名前: (パック, ファイル)
    "ui_click": ("kenney_interfaceSounds/Audio", "click_002.ogg"),
    "ui_select": ("kenney_interfaceSounds/Audio", "select_003.ogg"),
    "ui_hover": ("kenney_interfaceSounds/Audio", "tick_002.ogg"),
    "ui_deny": ("kenney_interfaceSounds/Audio", "error_004.ogg"),
    "ui_confirm": ("kenney_interfaceSounds/Audio", "confirmation_002.ogg"),
    "ui_open": ("kenney_interfaceSounds/Audio", "maximize_006.ogg"),
    "ui_close": ("kenney_interfaceSounds/Audio", "minimize_006.ogg"),
    "ui_glass": ("kenney_interfaceSounds/Audio", "glass_002.ogg"),
    "ui_drop": ("kenney_interfaceSounds/Audio", "drop_002.ogg"),
    "ui_bong": ("kenney_interfaceSounds/Audio", "bong_001.ogg"),
    "place": ("RPGsounds_Kenney/OGG", "bookPlace1.ogg"),
    "coins": ("RPGsounds_Kenney/OGG", "handleCoins.ogg"),
    "coins2": ("RPGsounds_Kenney/OGG", "handleCoins2.ogg"),
    "card_flip": ("RPGsounds_Kenney/OGG", "bookFlip2.ogg"),
    "card_deal": ("RPGsounds_Kenney/OGG", "cloth3.ogg"),
    "book_open": ("RPGsounds_Kenney/OGG", "bookOpen.ogg"),
    "latch": ("RPGsounds_Kenney/OGG", "metalLatch.ogg"),
    "creak": ("RPGsounds_Kenney/OGG", "creak1.ogg"),
    "thud": ("RPGsounds_Kenney/OGG", "dropLeather.ogg"),
    "chop": ("RPGsounds_Kenney/OGG", "chop.ogg"),
}


def kenney():
    os.makedirs(KEN, exist_ok=True)
    for z in KENNEY_ZIPS:
        d = os.path.join(KEN, z[:-4])
        if not os.path.isdir(d):
            data = get("https://opengameart.org/sites/default/files/" + z)
            zipfile.ZipFile(io.BytesIO(data)).extractall(d)
    # パーティクル: 黒地に白の絵を、明るさを不透明度にした白い画像へ
    for n in PARTICLES:
        p = os.path.join(OUT, "ext", "fx", n + ".png")
        if os.path.exists(p):
            continue
        src = Image.open(os.path.join(KEN, "kenney_particlePack", "PNG", n + ".png")).convert("RGBA")
        lum = ImageOps.grayscale(src.convert("RGB"))
        a = src.getchannel("A")
        alpha = Image.composite(lum, Image.new("L", src.size, 0), a)
        out = Image.merge("RGBA", (Image.new("L", src.size, 255),) * 3 + (alpha,))
        save_img(fit(out, 256), p)
    for n in UI_PARTS:
        shutil.copy(os.path.join(KEN, "UIpack_RPG", "PNG", n + ".png"), mk(os.path.join(OUT, "ext", "ui", n + ".png")))
    for n in ICONS:
        shutil.copy(os.path.join(KEN, "Kenney_gameIcons", "PNG", "White", "2x", n + ".png"), mk(os.path.join(OUT, "ext", "icon", n + ".png")))
    for n in BORDERS:
        src = Image.open(os.path.join(KEN, "kenney_fantasy-ui-borders", "PNG", "Double", "Border", n + ".png")).convert("RGBA")
        for tint, rgb in BORDER_TINTS.items():
            px = src.load()
            out = Image.new("RGBA", src.size)
            po = out.load()
            for y in range(src.height):
                for x in range(src.width):
                    r, g, b, al = px[x, y]
                    k = (r + g + b) / 765
                    po[x, y] = (round(rgb[0] * k), round(rgb[1] * k), round(rgb[2] * k), al)
            save_img(out, os.path.join(OUT, "ext", "frame", f"{n[-3:]}-{tint}.png"))
    # カードのバッジ(攻撃=丸ボタンを赤く、体力=ハートを緑、昇格=星を金)
    def tint_img(im, rgb, size):
        im = im.convert("RGBA").resize(size, Image.LANCZOS)
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                k = (r + g + b) / 765
                px[x, y] = (round(rgb[0] * k), round(rgb[1] * k), round(rgb[2] * k), a)
        return im
    def solid(n):  # 明るさ=不透明度の粒子を、塗りつぶした記号にする
        im = Image.open(os.path.join(OUT, "ext", "fx", n + ".png"))
        a = im.getchannel("A")
        im = im.crop(a.point(lambda v: 255 if v > 40 else 0).getbbox())
        a = im.getchannel("A").point(lambda v: min(255, v * 3))
        lum = im.getchannel("R")
        return Image.merge("RGBA", (lum, lum, lum, a))
    btn = Image.open(os.path.join(KEN, "UIpack_RPG", "PNG", "buttonRound_beige.png"))
    save_img(tint_img(btn, (236, 70, 58), (128, 138)), os.path.join(OUT, "ext", "ui", "badge-atk.png"))
    save_img(tint_img(solid("symbol_01"), (86, 214, 104), (128, 116)), os.path.join(OUT, "ext", "ui", "badge-hp.png"))
    save_img(tint_img(solid("symbol_02"), (255, 206, 70), (128, 124)), os.path.join(OUT, "ext", "ui", "badge-star.png"))
    for name, (pack, f) in SOUNDS.items():
        to_mp3(os.path.join(KEN, pack, f), os.path.join(OUT, "ext", "sfx", name + ".mp3"))
    print("kenney ok")


# ───────── Wesnoth ─────────
WI = os.path.join(WES, "data", "core", "images")
UI_I = os.path.join(WES, "images")
W_TILES: dict[str, str] = {}  # 盤のマス(いまは使っていない。地面は Poly Haven の絵を塗る)
W_COPY = [
    "misc/time-schedules/default/schedule-dawn.png", "misc/time-schedules/default/schedule-morning.png", "misc/time-schedules/default/schedule-afternoon.png",
    "misc/time-schedules/default/schedule-dusk.png", "misc/time-schedules/default/schedule-firstwatch.png", "misc/time-schedules/default/schedule-secondwatch.png",
    # 盤の周りに立てる切り絵
    "terrain/castle/dwarven-keep.png", "terrain/village/human-city.png", "terrain/village/human.png", "terrain/village/elven.png",
    "terrain/village/camp.png", "terrain/forest/great-tree.png", "scenery/pine1.png", "scenery/pine2.png", "scenery/oak-leaning.png",
    "scenery/well.png", "scenery/signpost.png", "scenery/tent-fancy-red.png", "scenery/monolith1.png",
    # アイテム・アイコン
    "items/gold-coins-small.png", "items/gold-coins-medium.png", "items/gold-coins-large.png", "items/ball-blue.png", "items/ball-magenta.png",
    "items/ball-green.png", "items/chest-plain-closed.png", "items/chest-plain-open.png", "items/ornate1.png", "items/ornate2.png",
    "items/book1.png", "items/book3.png", "items/sword.png", "items/potion-red.png", "items/key.png", "items/flower1.png",
    "icons/crossed_sword_and_hammer.png", "icons/shield_steel.png", "icons/scroll_red.png", "icons/book.png", "icons/book2.png",
    "icons/coins_copper.png", "icons/letter_and_ale.png", "icons/key_silver.png", "icons/helmet_crested.png", "icons/potion_red_small.png",
    "icons/ring_gold.png", "icons/jewelry_ring_prismatic.png",
    "misc/laurel.png", "misc/laurel-silver.png", "misc/laurel-bronze.png",
    # カードの攻撃の絵(ダメージの種類ごと)
    "attacks/sword-human.png", "attacks/spear.png", "attacks/mace.png", "attacks/fireball.png", "attacks/iceball.png", "attacks/faerie-fire.png",
    "icons/potion_red_medium.png",
    # 光輪・投射物(連番)
    *[f"halo/holy/light-beam-{i}.png" for i in range(1, 8)], *[f"halo/holy/halo{i}.png" for i in range(1, 7)],
    *[f"halo/elven/faerie-fire-halo{i}.png" for i in range(1, 8)], *[f"halo/elven/ice-halo{i}.png" for i in range(1, 10)],
    *[f"halo/elven/druid-healing{i}.png" for i in range(1, 9)], *[f"halo/undead/dark-magic-{i}.png" for i in range(1, 7)],
    *[f"halo/undead/black-magic-{i}.png" for i in range(1, 6)], *[f"halo/flame-burst-{i}.png" for i in range(1, 9)],
    *[f"halo/teleport-{i}.png" for i in range(1, 10)], *[f"halo/lightning-bolt-1-{i}.png" for i in range(1, 5)],
    *[f"halo/misc/leadership-flare-{i}.png" for i in range(1, 14)],
    "projectiles/missile-n.png", "projectiles/spear-n.png", "projectiles/stone.png", "projectiles/fireball-n.png",
    "projectiles/whitemissile-n.png", "projectiles/darkmissile-n.png", "projectiles/mud-glob.png", "projectiles/water-spray.png", "projectiles/thorns.png",
    *[f"projectiles/icemissile-n-{i}.png" for i in range(1, 8)], *[f"projectiles/fireball-impact-{i}.png" for i in range(1, 17)],
    *[f"projectiles/whitemissile-impact-{i}.png" for i in range(1, 9)], *[f"projectiles/fire-breath-n-{i}.png" for i in range(1, 6)],
]
# カードの枠: Wesnoth のダイアログ枠の部品(角・辺)を 9 分割の 1 枚にまとめる
W_NINE = ["opaque"]
W_UI = ["misc/leader-crown.png", "misc/icon-advance.png", "misc/orb@2x.png"]
W_ART = {  # 物語の絵(背景)と羊皮紙の地図
    "story/landscape-castle.webp": 1280, "story/landscape-battlefield.webp": 1280, "story/landscape-hills-01.webp": 1280,
    "story/landscape-mountains-02.webp": 1280, "story/landscape-desert.webp": 1280, "story/swamp-01.webp": 1280,
    "story/landscape-lava.webp": 1280, "story/wesmere.webp": 1280, "story/landscape-plain.webp": 1280, "story/landscape-coast.webp": 1280,
    "story/landscape-bridge_sun.webp": 1280, "maps/wesnoth.webp": 1024, "maps/titlescreen.webp": 1280,
}
W_SOUNDS = {
    "chest_open": "data/core/sounds/open-chest.wav", "holy_big": "data/core/sounds/magic-holy-1.ogg", "missile": "data/core/sounds/magicmissile.wav",
    "windup": "data/core/sounds/ship-ram-windup.ogg", "bell": "sounds/bell.wav", "gamestart": "sounds/gamestart.ogg", "expand": "sounds/expand.wav",
    "select_unit": "sounds/select-unit.wav", "w_button": "sounds/button.wav", "timer": "sounds/timer.wav",
}


# カードの絵の背景(陣営ごとの Wesnoth の物語の絵)
CARD_BG = {
    "kingdom": "story/landscape-castle.webp", "sylvan": "story/wesmere.webp", "horde": "story/landscape-battlefield_nohumans.webp",
    "undead": "story/swamp-02.jpg", "mountain": "story/landscape-mountains-01.webp", "dragon": "story/landscape-lava.webp",
    "dune": "story/landscape-desert.webp", "beast": "story/landscape-hills-02.webp",
}


def wesnoth():
    for fac, rel in CARD_BG.items():
        p = os.path.join(OUT, "ext", "cardbg", fac + ".jpg")
        if os.path.exists(p):
            continue
        im = Image.open(os.path.join(WI, rel)).convert("RGB")
        side = min(im.width, im.height)
        im = im.crop(((im.width - side) // 2, 0, (im.width + side) // 2, side)).resize((360, 360), Image.LANCZOS)
        save_img(im, mk(p), 72)
    for name, rel in W_TILES.items():
        im = Image.open(os.path.join(WI, rel)).convert("RGBA").crop((12, 12, 60, 60))
        save_img(im, os.path.join(OUT, "ext", "w", "tile", name + ".png"))
    for rel in W_COPY:
        dst = mk(os.path.join(OUT, "ext", "w", rel))
        if rel.startswith(("items/", "misc/")):
            # アイコンとして使うので透明な余白を切り落とす
            im = Image.open(os.path.join(WI, rel)).convert("RGBA")
            im.crop(im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()).save(dst)
        else:
            shutil.copy(os.path.join(WI, rel), dst)
    for rel in W_UI:
        im = Image.open(os.path.join(UI_I, rel)).convert("RGBA")
        im.crop(im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()).save(mk(os.path.join(OUT, "ext", "w", rel)))
    for k in W_NINE:
        p = mk(os.path.join(OUT, "ext", "nine", k + ".png"))
        im, cut = nine(os.path.join(UI_I, "dialogs", k))
        im.save(p)
        print("nine", k, im.size, cut)
    for rel, mx in W_ART.items():
        p = os.path.join(OUT, "ext", "art", os.path.basename(rel))
        if not os.path.exists(p):
            save_img(fit(Image.open(os.path.join(WI, rel)).convert("RGB"), mx), p, 78)
    for name, rel in W_SOUNDS.items():
        to_mp3(os.path.join(WES, rel), os.path.join(OUT, "ext", "sfx", name + ".mp3"))
    print("wesnoth ok")


def nine(base: str, mid=48):
    """角 4・辺 4 の部品を、辺を繰り返し並べて 1 枚の画像にする。返り値は (画像, (上, 右, 下, 左) の切り幅)。"""
    part = lambda k: Image.open(f"{base}-border-{k}.png").convert("RGBA")
    tl, tr, bl, br = part("topleft"), part("topright"), part("botleft"), part("botright")
    t, b, l, r = part("top"), part("bottom"), part("left"), part("right")
    L, R = max(tl.width, bl.width, l.width), max(tr.width, br.width, r.width)
    T, B = max(tl.height, tr.height, t.height), max(bl.height, br.height, b.height)
    W, H = L + mid + R, T + mid + B
    im = Image.new("RGBA", (W, H))
    for x in range(L, L + mid, t.width):
        im.paste(t.crop((0, 0, min(t.width, L + mid - x), t.height)), (x, 0))
    for x in range(L, L + mid, b.width):
        im.paste(b.crop((0, 0, min(b.width, L + mid - x), b.height)), (x, H - b.height))
    for y in range(T, T + mid, l.height):
        im.paste(l.crop((0, 0, l.width, min(l.height, T + mid - y))), (0, y))
    for y in range(T, T + mid, r.height):
        im.paste(r.crop((0, 0, r.width, min(r.height, T + mid - y))), (W - r.width, y))
    for piece, xy in ((tl, (0, 0)), (tr, (W - tr.width, 0)), (bl, (0, H - bl.height)), (br, (W - br.width, H - br.height))):
        im.paste(piece, xy)
    return im, (T, R, B, L)


def mk(p: str) -> str:
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


def to_mp3(src: str, dst: str):
    if os.path.exists(dst):
        return
    mk(dst)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-ac", "1", "-b:a", "96k", dst], check=True)


if __name__ == "__main__":
    polyhaven()
    kenney()
    wesnoth()
