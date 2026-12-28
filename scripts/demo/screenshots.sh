#!/bin/sh
set -eu
work=$(cd "$1" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
pid=$(cat "$work/demo.pid")
out="$work/shots"
mkdir -p "$out"

keys() { "$work/demo" keys "$pid" "$@"; }
command_line() { keys ":"; "$work/demo" text "$pid" "$1"; keys return; sleep 1.2; }
shot() { sleep 0.8; "$work/demo" shot "$pid" "$out/$1.png" ${2:-}; }

"$work/demo" size "$pid"
shot week-light
keys d; shot day
keys m; shot month
keys w t 0 l j j j v j j j; shot visual-selection
keys a; shot event-create
keys escape escape
keys cmd+k; shot command-palette
keys escape
keys ":"; "$work/demo" text "$pid" "theme "; shot command-line
keys escape
command_line "theme dark"; shot week-dark
command_line "theme dracula"; shot theme-dracula
command_line "theme light"; command_line "theme catppuccin"; shot theme-catppuccin
command_line "theme default"

keys w t
command_line "upcoming"; shot event-details
keys e; shot event-edit
keys escape escape escape
command_line "calendar add"; shot account-setup
keys return; shot account-google
keys escape

reset() {
  "$here/native.sh" reset "$work" "$1" >/dev/null 2>&1
  pid=$(cat "$work/demo.pid")
  "$work/demo" size "$pid"
}
for section in appearance keyboard accounts about; do
  reset 600
  command_line "settings $section"
  sleep 1
  shot "$section-settings" Settings
done

reset 600
"$work/demo" agenda "$pid"; sleep 1.2; "$work/demo" shot "$pid" "$out/menu-bar-agenda.png" popover

reset 11
sleep 75
shot reminder
