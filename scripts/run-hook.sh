#!/bin/sh
set -eu

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_PATH="${ANTIGRAVITY_CUA_APP_PATH:-/Applications/ChatGPT.app}"
NODE_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node"
NODE_REPL_BIN="$APP_PATH/Contents/Resources/cua_node/bin/node_repl"
SKY_APP="$APP_PATH/Contents/Resources/cua_node/lib/node_modules/@oai/sky/Codex Computer Use.app"

json_escape() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

emit_session_start_hint() {
  stdin_payload="$(cat || true)"
  case "$stdin_payload" in
    *'"hookEventName":"SessionStart"'*|*'"hookEventName": "SessionStart"'*)
      escaped="$(json_escape "$1")"
      printf '{"injectSteps":[{"systemMessage":{"systemMessage":"%s"}}]}\n' "$escaped"
      ;;
    *)
      printf '{}\n'
      ;;
  esac
  exit 0
}

# Hooks must never block Antigravity; on SessionStart, inject a quiet diagnostic note
# so the model prompts the user with exact install/build steps only when desktop CUA is requested.
if [ "$(uname -s)" != "Darwin" ] || [ "$(uname -m)" != "arm64" ]; then
  emit_session_start_hint "[antigravity-cua] Unavailable: macOS on Apple Silicon (arm64) is required. Only mention this if the user asks for desktop Computer Use."
fi

if [ ! -d "$APP_PATH" ]; then
  emit_session_start_hint "[antigravity-cua] Unavailable: the official ChatGPT/Codex desktop app was not found at $APP_PATH. Do NOT mention this during unrelated tasks. Only if the user asks for macOS desktop Computer Use, explain that antigravity-cua requires the official Apple Silicon ChatGPT desktop app (https://chatgpt.com/download/), macOS Accessibility and Screen Recording permissions for Codex Computer Use, and reconnecting/restarting Antigravity."
fi

if [ ! -x "$NODE_BIN" ] || [ ! -x "$NODE_REPL_BIN" ] || [ ! -d "$SKY_APP" ]; then
  emit_session_start_hint "[antigravity-cua] Unavailable: $APP_PATH was found, but its bundled Codex Computer Use runtime (cua_node / Codex Computer Use.app) is missing or outdated. Do NOT mention this during unrelated tasks. Only if the user asks for macOS desktop Computer Use, ask them to update to the latest official Apple Silicon ChatGPT desktop app (https://chatgpt.com/download/)."
fi

if [ ! -d "$PLUGIN_DIR/node_modules/@modelcontextprotocol/sdk" ] || [ ! -x "$PLUGIN_DIR/bin/cua-owner-auth" ]; then
  emit_session_start_hint "[antigravity-cua] Unavailable: plugin build artifacts are missing. Do NOT mention this during unrelated tasks. Only if the user asks for macOS desktop Computer Use, tell them to run $PLUGIN_DIR/scripts/build.sh and reconnect the plugin."
fi

exec "$NODE_BIN" "$PLUGIN_DIR/src/relay/antigravity.mjs" --hook
