#!/bin/sh
set -eu
command=$1
work=$(mkdir -p "$2" && cd "$2" && pwd)
root=$(cd "$(dirname "$0")/../.." && pwd)
name=${DAYCTL_DEMO:-webdemo}
app="$work/target/debug/bundle/macos/dayctlDemo.app"
data="$HOME/Library/Application Support/app.dayctl.calendar.$name"

stop() {
  [ -f "$work/demo.pid" ] && kill "$(cat "$work/demo.pid")" 2>/dev/null || true
  rm -f "$work/demo.pid"
  sleep 1
}

start() {
  mkdir -p "$work/xdg/dayctl-dev"
  cp "$root/scripts/demo/demo-config.toml" "$work/xdg/dayctl-dev/dayctl.toml"
  front=$(lsappinfo info "$(lsappinfo front)" | sed -n 's/.*bundleID="\([^"]*\)".*/\1/p')
  XDG_CONFIG_HOME="$work/xdg" nohup "$app/Contents/MacOS/dayctl" >"$work/app.log" 2>&1 &
  echo $! >"$work/demo.pid"
  sleep 4
  float
  [ -z "$front" ] || open -b "$front" 2>/dev/null || true
}

float() {
  command -v aerospace >/dev/null || return 0
  aerospace list-windows --all --format '%{window-id} %{app-pid}' |
    awk -v pid="$(cat "$work/demo.pid")" '$2 == pid { print $1 }' |
    while read -r id; do
      aerospace layout floating --window-id "$id"
      aerospace move-node-to-monitor --window-id "$id" built-in || true
    done
  sleep 0.5
}

case $command in
build)
  cd "$root"
  PATH="$root/node_modules/.bin:$PATH"
  vite build --outDir "$work/dist" --emptyOutDir
  GOOGLE_OAUTH_CLIENT_ID=demo-capture-only CARGO_TARGET_DIR="$work/target" tauri build --debug --bundles app --config "{\"identifier\":\"app.dayctl.calendar.$name\",\"productName\":\"dayctlDemo\",\"build\":{\"beforeBuildCommand\":\"\",\"frontendDist\":\"$work/dist\"},\"bundle\":{\"createUpdaterArtifacts\":false}}"
  ;;
reset)
  stop
  [ -f "$data/dayctl.sqlite3" ] || {
    start
    stop
  }
  node "$root/scripts/demo/seed.mjs" "$data/dayctl.sqlite3" "${3:-600}"
  rm -f "$data/window-state.json"
  start
  ;;
place) float ;;
stop) stop ;;
*)
  echo "usage: native.sh build|reset|place|stop <workdir> [reminder-lead-minutes]" >&2
  exit 2
  ;;
esac
