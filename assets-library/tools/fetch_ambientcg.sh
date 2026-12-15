#!/bin/bash
# usage: [RES=2K] tools/fetch_ambientcg.sh idlist.txt /tmp/dl local/textures/ambientcg
# Downloads a zip per ambientCG asset id (default 1K), drops NormalDX/DCC files, re-encodes JPG q82,
# turns the preview PNG into a 256px thumb.jpg. Needs curl, unzip, ImageMagick.
LIST=$1; DL=$2; OUT=$3
mkdir -p "$DL" "$OUT"
fetch() {
  id=$1; DL=$2; OUT=$3
  [ -d "$OUT/$id" ] && return
  case "$id" in Decal*|Atlas*) fmt=PNG;; *) fmt=JPG;; esac
  z="$DL/$id.zip"
  curl -sL --retry 3 -o "$z" "https://ambientcg.com/get?file=${id}_${RES:-1K}-${fmt}.zip" || return
  tmp="$DL/x_$id"; rm -rf "$tmp"; mkdir -p "$tmp"
  unzip -qo "$z" -d "$tmp" || { echo "BAD $id"; return; }
  mkdir -p "$OUT/$id"
  for f in "$tmp"/*; do
    b=$(basename "$f")
    case "$b" in
      *NormalDX*|*.usda|*.usdc|*.mtlx|*.blend|*.tres|*.mtl|*.obj) continue;;
      "$id.png") convert "$f" -resize 256x256 -quality 80 "$OUT/$id/thumb.jpg";;
      *.jpg) convert "$f" -strip -quality 82 "$OUT/$id/$b";;
      *.png) cp "$f" "$OUT/$id/$b";;
    esac
  done
  rm -rf "$tmp" "$z"
  echo "OK $id"
}
export -f fetch
xargs -P 6 -I{} bash -c 'fetch "$@"' _ {} "$DL" "$OUT" < "$LIST"
