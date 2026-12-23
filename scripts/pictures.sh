#!/usr/bin/env bash
# Draws each face's icon files and the picture a shared link shows, into site/faces/<face>/public/.
#
#   scripts/pictures.sh FONT-FOLDER [face ...]
#
# FONT-FOLDER holds the faces' fonts as TTF files, named as site/share.ts names them
# (grandstander-800.ttf, andika-bold.ttf, oldstandard-regular.ttf, oldstandard-italic.ttf,
# londrina-black.ttf). Needs node 22, python3 with fontTools, rsvg-convert and ImageMagick.
set -euo pipefail
cd "$(dirname "$0")/.."

fonts=${1:?Give the folder that holds the TTF files.}
shift
faces=("$@")
[ ${#faces[@]} -gt 0 ] || faces=(a b c)
python=${PYTHON:-python3}
work=$(mktemp -d)

for face in "${faces[@]}"; do
  out="site/faces/$face/public"
  FACE=$face node --experimental-strip-types --no-warnings site/share.ts icon > "$out/icon.svg"
  FACE=$face node --experimental-strip-types --no-warnings site/share.ts share > "$work/share.svg"
  "$python" scripts/outline-text.py "$work/share.svg" "$fonts" > "$work/outlined.svg"
  rsvg-convert "$work/outlined.svg" -o "$work/share.png"
  magick "$work/share.png" -strip -colors 128 "PNG8:$out/share.png"
  for size in 180:apple-touch-icon 192:icon-192 512:icon-512; do
    rsvg-convert -w "${size%%:*}" -h "${size%%:*}" "$out/icon.svg" -o "$work/icon.png"
    magick "$work/icon.png" -strip -colors 16 "PNG8:$out/${size##*:}.png"
  done
  rsvg-convert -w 32 -h 32 "$out/icon.svg" -o "$work/32.png"
  rsvg-convert -w 16 -h 16 "$out/icon.svg" -o "$work/16.png"
  magick "$work/16.png" "$work/32.png" "$out/favicon.ico"
  echo "$face: $(ls "$out" | tr '\n' ' ')"
done
