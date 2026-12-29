#!/bin/sh
set -eu
work=$(cd "$1" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
out="$work/shots"
mkdir -p "$out"

keys() { "$work/demo" keys "$pid" "$@"; }
text() { "$work/demo" text "$pid" "$1"; }
command_line() { keys ":"; text "$1"; keys return; sleep 1.2; }
layout() { keys o l; sleep 0.4; text "$1"; keys return; sleep 0.8; }
shot() {
  sleep 0.8
  "$work/demo" shot "$pid" "$out/$1.png" ${2:-}
  [ "$(sips -g pixelWidth "$out/$1.png" | awk '/pixelWidth/ { print $2 }')" -ge 1400 ] ||
    { echo "$1 is not a Retina capture" >&2; exit 1; }
}
reset() {
  "$here/native.sh" reset "$work" "$1" >/dev/null 2>&1
  pid=$(cat "$work/demo.pid")
  "$work/demo" size "$pid"
  sleep 1
}

start_at_noon() { command_line "goto today 8:00"; command_line "goto today 13:00"; }

calendar() {
  reset 1400
  start_at_noon; shot week-light
  command_line "theme dark"; shot week-dark
  for theme in dracula tokyo-night; do command_line "theme $theme"; shot "theme-$theme"; done
  command_line "theme light"
  for theme in catppuccin nord gruvbox; do command_line "theme $theme"; shot "theme-$theme"; done
  command_line "theme default"
  keys cmd+k; sleep 0.5; text "task"; shot command-palette; keys escape
  keys ":"; text "theme "; shot command-line; keys escape
  keys d; start_at_noon; shot day
  keys m; shot month
  keys w; command_line "goto friday 8:00"; command_line "goto friday 11:15"
  keys v j j j j; shot visual-selection
  keys a; sleep 0.5; text "Focus time"; shot event-create
  keys escape escape escape
  command_line "calendar add"; shot account-setup
}

tasks() {
  reset 1400
  start_at_noon
  keys cmd+2 g t; shot tasks-today
  keys a; sleep 0.4; text "Book a meeting room @wo"; shot task-capture; keys escape escape
  keys g c "]"; shot tasks-list
  keys "]" "]" g g i; shot task-details
  command_line "theme dark"; shot task-details-dark; command_line "theme light"
  keys g t; layout "day plan"; shot tasks-planning
  command_line "theme dark"; shot tasks-planning-dark; command_line "theme light"
  keys g i g g P; sleep 1; keys l l 1 6 k J J; shot task-placement
}

settings() {
  for section in appearance workspace keyboard; do
    reset 1400
    command_line "settings $section"
    "$here/native.sh" place "$work"
    sleep 1
    shot "$section-settings" Settings
  done
}

menu_bar() {
  reset 11
  "$work/demo" agenda "$pid"
  sleep 1.2
  "$work/demo" shot "$pid" "$out/menu-bar-agenda.png" popover
}

shift
for part in ${*:-calendar tasks settings menu_bar}; do "$part"; done
