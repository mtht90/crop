#!/bin/bash
# List the most-favorited OpenGameArt entries per art type (2D=9, 3D=10, Music=12, SFX=13, Texture=14).
# usage: tools/oga_list.sh [pages=3] > tools/.cache/oga_list.txt   (48 entries per page)
PAGES=${1:-3}
for t in 9 10 12 13 14; do
  for ((pg = 0; pg < PAGES; pg++)); do
    curl -s "https://opengameart.org/art-search-advanced?keys=&field_art_type_tid%5B%5D=$t&sort_by=count&sort_order=DESC&items_per_page=48&page=$pg" |
      grep -o 'href="/content/[^"]*"' | sed 's/href="\/content\///;s/"//' | grep -v '^faq$' | awk '!seen[$0]++' | sed "s/^/$t /"
  done
done
