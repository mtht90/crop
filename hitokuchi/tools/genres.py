# ジャンル名とファイル名(src/<file>.jsonl)の対応。並びは系統順
GENRES = [
    ("ことわざ", "kotowaza"), ("漢字", "kanji"), ("語源", "gogen"), ("英語", "eigo"), ("和製英語", "waseieigo"),
    ("ライフハック", "lifehack"), ("食べ物", "tabemono"), ("体", "karada"), ("お金", "okane"), ("法律", "houritsu"),
    ("今日は何の日", "kyou"), ("歴史", "rekishi"), ("世界", "sekai"), ("生き物", "ikimono"), ("科学", "kagaku"),
    ("心理", "shinri"), ("名言", "meigen"), ("仕事", "shigoto"),
    ("名前", "namae"), ("色", "iro"),
]
FILE_OF = {g: f for g, f in GENRES}
GENRE_OF = {f: g for g, f in GENRES}
