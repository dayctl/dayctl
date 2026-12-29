#!/bin/sh
set -eu
work=$(cd "$1" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)

"$here/native.sh" reset "$work" 1400
pid=$(cat "$work/demo.pid")
"$work/demo" size "$pid"
for time in 8:00 13:00; do
  "$work/demo" keys "$pid" ":"
  "$work/demo" text "$pid" "goto today $time"
  "$work/demo" keys "$pid" return
done
sleep 2
"$work/demo" record "$pid" "$work"
"$here/native.sh" stop "$work"
"$work/demo" compose "$work" "$root"
