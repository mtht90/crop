#!/bin/sh
# Salamander Grand Piano(npm の @audio-samples/piano-mp3-velocity*)を、
# このアプリ用に短く切って public/piano に置く。ffmpeg が必要。
#   sh scripts/make-samples.sh
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for v in 6 12; do
  (cd "$tmp" && npm pack "@audio-samples/piano-mp3-velocity$v@1.0.5" >/dev/null 2>&1 && mkdir "v$v" && tar xzf ./*velocity$v-*.tgz -C "v$v")
  for f in "$tmp/v$v"/package/audio/*.mp3; do
    name=$(basename "$f" "v$v.mp3" | tr '#' 's')   # D#1 → Ds1
    case $name in *1|*0) len=11 ;; *2) len=10 ;; *3) len=9 ;; *4) len=7.5 ;; *5) len=6 ;; *6) len=4 ;; *) len=2.5 ;; esac
    ffmpeg -v error -y -i "$f" -t "$len" \
      -af "afade=t=out:st=$(echo "$len*0.6" | bc -l):d=$(echo "$len*0.4" | bc -l)" \
      -map_metadata -1 -c:a libmp3lame -b:a 96k "public/piano/$name-$v.mp3"
  done
done
ls public/piano | wc -l
du -sh public/piano
