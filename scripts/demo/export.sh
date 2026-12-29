#!/bin/sh
set -eu
work=$(cd "$1" && pwd)
root=$(cd "$(dirname "$0")/../.." && pwd)
assets="$root/assets/screenshots"
media="$root/demo-output"
movie="$work/dayctl-demo.mp4"
mkdir -p "$assets" "$media"

webp() { cwebp -quiet -q "${3:-86}" -sharp_yuv -resize "$2" 0 "$work/shots/$1.png" -o "$assets/$1.webp"; }
crop() { cwebp -quiet -q 88 -sharp_yuv -crop $2 "$work/shots/$1.png" -o "$assets/$1-crop.webp"; }

for name in week-light week-dark day month visual-selection event-create command-palette command-line \
  account-setup tasks-today tasks-list task-details task-details-dark tasks-planning \
  tasks-planning-dark task-placement appearance-settings workspace-settings keyboard-settings; do
  webp "$name" 2200
done
for name in dracula tokyo-night catppuccin nord gruvbox; do webp "theme-$name" 1600; done
for name in calendar-sharing invitation; do
  [ ! -f "$work/shots/$name.png" ] || cwebp -quiet -q 92 -sharp_yuv "$work/shots/$name.png" -o "$assets/$name.webp"
done
webp menu-bar-agenda 640 90
crop command-palette "560 160 1440 1080"
crop command-line "500 520 1440 1080"
crop task-capture "640 90 1760 760"

avconvert --source "$movie" --output "$media/dayctl-demo.mp4" --preset Preset1920x1080 --replace >/dev/null
rm -rf "$work/preview" "$work/poster"
"$work/demo" frames "$movie" "$work/preview" "${2:-2.5}" "${3:-24}" 6 1280
img2webp -loop 0 -d 167 -lossy -q 70 -m 6 "$work"/preview/*.png -o "$assets/demo-preview.webp"
"$work/demo" frames "$movie" "$work/poster" "${4:-14}" "$(echo "${4:-14} + 0.1" | bc)" 10 1920
cwebp -quiet -q 88 -sharp_yuv "$work/poster/000.png" -o "$media/dayctl-demo-poster.webp"
ls -l "$assets" "$media"
