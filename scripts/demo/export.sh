#!/bin/sh
set -eu
work=$(cd "$1" && pwd)
root=$(cd "$(dirname "$0")/../.." && pwd)
assets="$root/assets/screenshots"
media="$root/demo-output"
movie="$work/dayctl-demo.mp4"
mkdir -p "$assets" "$media"

webp() { cwebp -quiet -q 90 -sharp_yuv -resize "$3" 0 "$work/shots/$1.png" -o "$assets/$2.webp"; }
for name in week-light week-dark day month visual-selection command-palette command-line \
  event-create event-edit account-setup appearance-settings keyboard-settings reminder; do
  webp "$name" "$name" 2000
done
for name in calendar-sharing invitation; do
  cwebp -quiet -q 92 -sharp_yuv "$work/shots/$name.png" -o "$assets/$name.webp"
done
webp theme-dracula theme-dracula 1200
webp theme-catppuccin theme-catppuccin 1200
webp menu-bar-agenda menu-bar-agenda 640

from=$(node -e 'const c=require(process.argv[1]);process.stdout.write(String(c.find(x=>x.keys==="v").time-2))' "$work/cues.json")
rm -rf "$work/preview"
"$work/demo" frames "$movie" "$work/preview" "$from" "$(echo "$from + 14" | bc)" 8 1280
img2webp -loop 0 -d 125 -lossy -q 72 -m 6 "$work"/preview/*.png -o "$assets/demo-preview.webp"

rm -rf "$work/poster"
"$work/demo" frames "$movie" "$work/poster" 4 4.1 10 1920
cwebp -quiet -q 90 -sharp_yuv "$work/poster/000.png" -o "$media/dayctl-demo-poster.webp"
cp "$movie" "$media/dayctl-demo.mp4"
ls -l "$assets" "$media"
