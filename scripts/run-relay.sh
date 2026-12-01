#!/bin/sh
set -eu

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_PATH="${ANTIGRAVITY_CUA_APP_PATH:-/Applications/ChatGPT.app}"
NODE_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node"
NODE_REPL_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node_repl"
SKY_APP="$APP_PATH/Contents/Resources/cua_node/lib/node_modules/@oai/sky/Codex Computer Use.app"

if [ ! -d "$APP_PATH" ]; then
  echo "antigravity-cua: official ChatGPT/Codex desktop app not found at $APP_PATH. Install it from https://chatgpt.com/download/ (Apple Silicon)." >&2
  exit 127
fi

if [ ! -x "$NODE_BIN" ] || [ ! -x "$NODE_REPL_BIN" ] || [ ! -d "$SKY_APP" ]; then
  echo "antigravity-cua: $APP_PATH is missing its bundled Codex CUA runtime (cua_node / Codex Computer Use.app). Please update ChatGPT.app from https://chatgpt.com/download/." >&2
  exit 127
fi

if [ ! -d "$PLUGIN_DIR/node_modules/@modelcontextprotocol/sdk" ]; then
  echo "antigravity-cua: dependencies not installed. Run $PLUGIN_DIR/scripts/build.sh first." >&2
  exit 1
fi

export ANTIGRAVITY_CUA_APPS_SCRIPT="$PLUGIN_DIR/scripts/cua-apps.sh"
exec "$NODE_BIN" "$PLUGIN_DIR/src/relay/antigravity.mjs" "$NODE_BIN" "$PLUGIN_DIR/src/core/runtime.mjs" "$@"
