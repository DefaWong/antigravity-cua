#!/bin/sh
set -eu

APP_PATH="${ANTIGRAVITY_CUA_APP_PATH:-/Applications/ChatGPT.app}"
NODE_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node"

if [ ! -x "$NODE_BIN" ]; then
  echo "antigravity-cua: ChatGPT.app Node runtime not found at $NODE_BIN. Install the official ChatGPT desktop app (Apple Silicon)." >&2
  exit 127
fi

exec "$NODE_BIN" "$@"
