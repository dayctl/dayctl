#!/bin/sh
set -eu
work=$(cd "$1" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)

"$here/native.sh" reset "$work" 11
pid=$(cat "$work/demo.pid")
"$work/demo" size "$pid"
sleep $((60 - $(date +%S) + 24))
"$work/demo" record "$pid" "$work"
"$here/native.sh" stop "$work"
"$work/demo" compose "$work" "$root"
