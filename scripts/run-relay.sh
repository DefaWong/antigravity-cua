#!/bin/sh
set -eu

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_PATH="${ANTIGRAVITY_CUA_APP_PATH:-/Applications/ChatGPT.app}"
NODE_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node"

if [ ! -x "$NODE_BIN" ]; then
  echo "antigravity-cua: ChatGPT.app Node runtime not found at $NODE_BIN. Install the official ChatGPT desktop app." >&2
  exit 127
fi

if [ ! -d "$PLUGIN_DIR/node_modules/@modelcontextprotocol/sdk" ]; then
  echo "antigravity-cua: dependencies not installed. Run $PLUGIN_DIR/scripts/build.sh first." >&2
  exit 1
fi

export ANTIGRAVITY_CUA_APPS_SCRIPT="$PLUGIN_DIR/scripts/cua-apps.sh"
exec "$NODE_BIN" "$PLUGIN_DIR/src/relay/antigravity.mjs" "$NODE_BIN" "$PLUGIN_DIR/src/core/runtime.mjs" "$@"
