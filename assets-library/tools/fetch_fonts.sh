#!/bin/bash
# usage: fonts.sh out_dir tmp_dir  (font ids on stdin: "id weights category")
OUT=$1; T=$2; mkdir -p "$OUT" "$T"
while read id weights cat; do
  [ -z "$id" ] && continue
  meta=$(curl -s "https://registry.npmjs.org/@fontsource/$id/latest")
  url=$(echo "$meta" | python3 -c "import json,sys;print(json.load(sys.stdin)['dist']['tarball'])" 2>/dev/null) || { echo "NA $id"; continue; }
  rm -rf "$T/$id"; mkdir -p "$T/$id"; curl -sL "$url" | tar xz -C "$T/$id"
  P="$T/$id/package"; mkdir -p "$OUT/$id/files"
  : > "$OUT/$id/font.css"
  for w in ${weights//,/ }; do
    css="$P/$w.css"; [ -f "$css" ] || continue
    # keep only woff2 sources
    sed -E 's/, *url\([^)]*\.woff\) format\(.woff.\)//g' "$css" >> "$OUT/$id/font.css"
    grep -o "files/[^)]*\.woff2" "$css" | sort -u | while read f; do cp "$P/$f" "$OUT/$id/$f"; done
  done
  cp "$P/LICENSE" "$OUT/$id/LICENSE" 2>/dev/null
  python3 -c "import json;m=json.load(open('$P/metadata.json')) if __import__('os').path.exists('$P/metadata.json') else {};p=json.load(open('$P/package.json'));print(json.dumps({'id':'$id','family':m.get('family',p.get('name')),'category':'$cat','license':p.get('license'),'weights':'$weights'.split(','),'subsets':m.get('subsets',[])}))" > "$OUT/$id/meta.json"
  echo "OK $id $(du -sh "$OUT/$id" | cut -f1)"
done
