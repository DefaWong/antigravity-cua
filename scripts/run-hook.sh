#!/bin/sh
set -eu

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_PATH="${ANTIGRAVITY_CUA_APP_PATH:-/Applications/ChatGPT.app}"
NODE_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node"

# Hooks must never block Antigravity when ChatGPT.app or dependencies are unavailable.
if [ ! -x "$NODE_BIN" ] || [ ! -d "$PLUGIN_DIR/node_modules/@modelcontextprotocol/sdk" ]; then
  printf '{}\n'
  exit 0
fi

exec "$NODE_BIN" "$PLUGIN_DIR/src/relay/antigravity.mjs" --hook
