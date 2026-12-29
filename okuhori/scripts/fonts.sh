#!/bin/sh
# 画面に出る文字だけを抜き出したフォントを作る(文言を変えたら実行)。要 pip install fonttools brotli
cd "$(dirname "$0")/.."
cat index.html src/*.ts > /tmp/okuhori-chars.txt
printf '0123456789,.+-%%/!()億兆万円分秒' >> /tmp/okuhori-chars.txt
for p in "DelaGothicOne-Regular dela" "MPLUSRounded1c-ExtraBold maru"; do set -- $p
  pyftsubset "../incremental-assets/fonts/$1.ttf" --text-file=/tmp/okuhori-chars.txt --flavor=woff2 --output-file="src/assets/$2.woff2"
done
