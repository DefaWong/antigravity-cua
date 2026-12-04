#!/bin/sh
set -eu

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_PATH="${ANTIGRAVITY_CUA_APP_PATH:-/Applications/ChatGPT.app}"
NODE_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node"
NODE_REPL_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node_repl"
SKY_APP="$APP_PATH/Contents/Resources/cua_node/lib/node_modules/@oai/sky/Codex Computer Use.app"

# Hooks must never block Antigravity; fail open with `{}` when prerequisites are missing.
if [ "$(uname -s)" != "Darwin" ] || [ "$(uname -m)" != "arm64" ] \
  || [ ! -d "$APP_PATH" ] \
  || [ ! -x "$NODE_BIN" ] || [ ! -x "$NODE_REPL_BIN" ] || [ ! -d "$SKY_APP" ] \
  || [ ! -d "$PLUGIN_DIR/node_modules/@modelcontextprotocol/sdk" ] || [ ! -x "$PLUGIN_DIR/bin/cua-owner-auth" ]; then
  printf '{}\n'
  exit 0
fi

exec "$NODE_BIN" "$PLUGIN_DIR/src/relay/antigravity.mjs" --hook
