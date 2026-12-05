#!/bin/bash

set -u
umask 077

APP_NAME="NetworkPilot Personal"
DEFAULT_PORT="38473"

alert_failure() {
  local message="$1"
  printf '%s: %s\n' "$APP_NAME" "$message" >&2
  if [ "${NETWORKPILOT_LAUNCHER_NO_GUI:-0}" != "1" ] && [ -x /usr/bin/osascript ]; then
    /usr/bin/osascript - "$message" <<'APPLESCRIPT' >/dev/null 2>&1 || true
on run argv
  display alert "NetworkPilot Personal could not open" message (item 1 of argv) as critical buttons {"OK"} default button "OK"
end run
APPLESCRIPT
  fi
  exit 1
}

trim_line() {
  /usr/bin/sed -n '1{s/[[:space:]]*$//;p;}' "$1"
}

resolve_directory() {
  (cd "$1" 2>/dev/null && /bin/pwd -P) || return 1
}

SCRIPT_DIR="$(resolve_directory "$(/usr/bin/dirname "$0")")" || alert_failure "The application bundle is incomplete."
CONTENTS_DIR="$(resolve_directory "$SCRIPT_DIR/..")" || alert_failure "The application bundle is incomplete."
RESOURCES_DIR="$CONTENTS_DIR/Resources"

PROFILE_ROOT="${NETWORKPILOT_LAUNCHER_PROFILE_ROOT:-${HOME:?}/Library/Application Support/NetworkPilot Personal}"
STATE_DIR="$PROFILE_ROOT/Launcher"
LOG_PATH="$STATE_DIR/server.log"
PID_PATH="$STATE_DIR/server.pid"
PORT_PATH="$STATE_DIR/server.port"
ROOT_PATH="$STATE_DIR/server.project-root"
BUILD_PATH="$STATE_DIR/server.build-id"
LOCK_PATH="$STATE_DIR/launch.lock"

/bin/mkdir -p "$STATE_DIR" || alert_failure "The launcher state directory could not be created."
if ! /bin/mkdir "$LOCK_PATH" 2>/dev/null; then
  alert_failure "Another NetworkPilot launch is already in progress. Try again in a moment."
fi
release_lock() { /bin/rmdir "$LOCK_PATH" 2>/dev/null || true; }
trap release_lock EXIT

PROJECT_ROOT="${NETWORKPILOT_PROJECT_ROOT:-}"
if [ -z "$PROJECT_ROOT" ] && [ -f "$PROFILE_ROOT/project-root" ]; then
  PROJECT_ROOT="$(trim_line "$PROFILE_ROOT/project-root")"
fi
if [ -z "$PROJECT_ROOT" ] && [ -f "$RESOURCES_DIR/project-root" ]; then
  PROJECT_ROOT="$(trim_line "$RESOURCES_DIR/project-root")"
fi
[ -n "$PROJECT_ROOT" ] || alert_failure "No NetworkPilot project location is configured."
case "$PROJECT_ROOT" in \~/*) PROJECT_ROOT="${HOME:?}/${PROJECT_ROOT#\~/}";; esac
PROJECT_ROOT="$(resolve_directory "$PROJECT_ROOT")" || alert_failure "The configured NetworkPilot project folder is unavailable."

[ -f "$PROJECT_ROOT/package.json" ] || alert_failure "The configured folder is not a NetworkPilot checkout."
if ! /usr/bin/grep -Eq '"name"[[:space:]]*:[[:space:]]*"network-pilot"' "$PROJECT_ROOT/package.json"; then
  alert_failure "The configured folder is not a NetworkPilot checkout."
fi
[ -f "$PROJECT_ROOT/.next/BUILD_ID" ] || alert_failure "The NetworkPilot production build is missing. Run npm install and npm run build in the project folder."
[ -f "$PROJECT_ROOT/node_modules/next/dist/bin/next" ] || alert_failure "NetworkPilot dependencies are missing. Run npm install and npm run build in the project folder."

NODE_BINARY="${NETWORKPILOT_NODE_BINARY:-}"
if [ -z "$NODE_BINARY" ]; then
  for candidate in /opt/homebrew/bin/node /usr/local/bin/node; do
    if [ -x "$candidate" ]; then NODE_BINARY="$candidate"; break; fi
  done
fi
if [ -z "$NODE_BINARY" ]; then NODE_BINARY="$(command -v node 2>/dev/null || true)"; fi
[ -x "$NODE_BINARY" ] || alert_failure "Node.js 22 or newer is required. Install Node.js, then try again."

NODE_MAJOR="$($NODE_BINARY -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || true)"
NODE_ARCH="$($NODE_BINARY -p 'process.arch' 2>/dev/null || true)"
case "$NODE_MAJOR" in ''|*[!0-9]*) alert_failure "The installed Node.js version could not be read.";; esac
[ "$NODE_MAJOR" -ge 22 ] || alert_failure "Node.js 22 or newer is required."
[ "$NODE_ARCH" = "arm64" ] || alert_failure "This launcher requires an Apple Silicon (arm64) Node.js runtime."

PORT="${NETWORKPILOT_LAUNCHER_PORT:-$DEFAULT_PORT}"
case "$PORT" in ''|*[!0-9]*) alert_failure "The configured launcher port is invalid.";; esac
if [ "$PORT" -lt 1024 ] || [ "$PORT" -gt 65535 ]; then alert_failure "The configured launcher port is invalid."; fi
BUILD_ID="$(trim_line "$PROJECT_ROOT/.next/BUILD_ID")"
[ -n "$BUILD_ID" ] || alert_failure "The NetworkPilot production build identifier is missing."

listener_pids() {
  /usr/sbin/lsof -nP -t -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | /usr/bin/sort -u
}

server_is_owned() {
  local pid="$1" cwd command endpoint
  kill -0 "$pid" 2>/dev/null || return 1
  cwd="$(/usr/sbin/lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | /usr/bin/sed -n 's/^n//p' | /usr/bin/head -1)"
  [ "$cwd" = "$PROJECT_ROOT" ] || return 1
  command="$(/bin/ps -p "$pid" -o command= 2>/dev/null || true)"
  case "$command" in *next-server*|*node_modules/next/dist/bin/next*) ;; *) return 1;; esac
  endpoint="$(/usr/sbin/lsof -a -p "$pid" -nP -iTCP:"$PORT" -sTCP:LISTEN -Fn 2>/dev/null | /usr/bin/sed -n 's/^n//p')"
  printf '%s\n' "$endpoint" | /usr/bin/grep -Eq "^127\\.0\\.0\\.1:${PORT}$" || return 1
  return 0
}

open_workspace() {
  local url="http://127.0.0.1:${PORT}/today"
  if [ "${NETWORKPILOT_LAUNCHER_SKIP_OPEN:-0}" != "1" ]; then
    /usr/bin/open "$url" || alert_failure "NetworkPilot started, but the browser could not be opened. Visit $url manually."
  fi
  printf 'NetworkPilot Personal ready: %s (PID %s)\n' "$url" "$1"
}

if [ -f "$PID_PATH" ]; then
  EXISTING_PID="$(trim_line "$PID_PATH")"
  EXISTING_PORT="$(trim_line "$PORT_PATH" 2>/dev/null || true)"
  EXISTING_ROOT="$(trim_line "$ROOT_PATH" 2>/dev/null || true)"
  EXISTING_BUILD="$(trim_line "$BUILD_PATH" 2>/dev/null || true)"
  if kill -0 "$EXISTING_PID" 2>/dev/null; then
    [ "$EXISTING_PORT" = "$PORT" ] || alert_failure "The running launcher server uses a different port. Stop it before changing launcher ports."
    [ "$EXISTING_ROOT" = "$PROJECT_ROOT" ] || alert_failure "The running launcher server belongs to a different NetworkPilot checkout."
    [ "$EXISTING_BUILD" = "$BUILD_ID" ] || alert_failure "A previous NetworkPilot build is still running. Stop it before opening the new build."
    server_is_owned "$EXISTING_PID" || alert_failure "The recorded launcher PID is active but no longer matches NetworkPilot's ownership checks. It was not reused or stopped."
    /usr/bin/curl --fail --silent --show-error --max-time 5 "http://127.0.0.1:${PORT}/today" >/dev/null || alert_failure "The owned NetworkPilot server is running but not healthy. See $LOG_PATH."
    open_workspace "$EXISTING_PID"
    exit 0
  fi
  /bin/rm -f "$PID_PATH" "$PORT_PATH" "$ROOT_PATH" "$BUILD_PATH"
fi

OCCUPANTS="$(listener_pids)"
if [ -n "$OCCUPANTS" ]; then
  alert_failure "Local port $PORT is already in use by another process. NetworkPilot did not reuse or stop it."
fi

printf '\n[%s] Starting build %s from %s\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" "$BUILD_ID" "$PROJECT_ROOT" >>"$LOG_PATH"
(
  cd "$PROJECT_ROOT" || exit 1
  exec /usr/bin/env HOSTNAME=127.0.0.1 PORT="$PORT" "$NODE_BINARY" "$PROJECT_ROOT/node_modules/next/dist/bin/next" start --hostname 127.0.0.1 --port "$PORT"
) >>"$LOG_PATH" 2>&1 &
START_PID=$!

READY_PID=""
attempt=0
while [ "$attempt" -lt 80 ]; do
  attempt=$((attempt + 1))
  if ! kill -0 "$START_PID" 2>/dev/null; then
    break
  fi
  for candidate in $(listener_pids); do
    if server_is_owned "$candidate" && /usr/bin/curl --fail --silent --max-time 2 "http://127.0.0.1:${PORT}/today" >/dev/null 2>&1; then
      READY_PID="$candidate"
      break 2
    fi
  done
  /bin/sleep 0.25
done

if [ -z "$READY_PID" ]; then
  if kill -0 "$START_PID" 2>/dev/null; then kill "$START_PID" 2>/dev/null || true; fi
  LAST_LOG="$(/usr/bin/tail -n 12 "$LOG_PATH" 2>/dev/null || true)"
  alert_failure "The local server did not become ready on 127.0.0.1:$PORT. See $LOG_PATH. ${LAST_LOG}"
fi

printf '%s\n' "$READY_PID" >"$PID_PATH"
printf '%s\n' "$PORT" >"$PORT_PATH"
printf '%s\n' "$PROJECT_ROOT" >"$ROOT_PATH"
printf '%s\n' "$BUILD_ID" >"$BUILD_PATH"
open_workspace "$READY_PID"
